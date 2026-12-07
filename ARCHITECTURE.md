# Architecture

Movie Memory is a single Next.js application (App Router) with four layers. Pages render on the server, client components call a small REST API, business logic lives in services, and all external systems are reached through one integration module each.

## System overview

```mermaid
flowchart TD
    U["User / Browser"]

    subgraph APP["Next.js Full-Stack Application"]
        subgraph P["Presentation Layer"]
            PAGES["Server Components<br/>Landing · Onboarding · Dashboard<br/>(session check, redirects)"]
            CLIENT["Client Components<br/>MovieForm · MovieFact · Avatar"]
        end

        subgraph A["API Layer (Route Handlers)"]
            AUTH["/api/auth/*<br/>Auth.js handlers"]
            MOVIE["PUT /api/me/movie"]
            FACT["POST · GET /api/fact"]
        end

        subgraph B["Business Logic Layer"]
            US["userService.ts<br/>Favorite movie · set-once update"]
            FS["factService.ts<br/>Cache · Lease · Ownership<br/>Cooldown · Failure recovery"]
        end

        subgraph I["Integration Layer"]
            AJ["Auth.js<br/>(auth.ts)"]
            PR["Prisma client<br/>(lib/prisma.ts)"]
            AI["OpenAI SDK<br/>(lib/openai.ts)"]
        end

        PAGES --> CLIENT
        PAGES --> AJ
        PAGES --> US
        CLIENT --> MOVIE
        CLIENT --> FACT

        AUTH --> AJ
        MOVIE --> AJ
        FACT --> AJ
        MOVIE --> US
        FACT --> US
        FACT --> FS

        US --> PR
        FS --> PR
        FS --> AI
        AJ --> PR
    end

    U --> PAGES
    U --> CLIENT

    AJ --> G["Google OAuth"]
    PR --> DB[("PostgreSQL")]
    AI --> O["OpenAI API"]

    style P fill:#dbeafe,stroke:#2563eb,color:#111827
    style A fill:#ede9fe,stroke:#7c3aed,color:#111827
    style B fill:#dcfce7,stroke:#16a34a,color:#111827
    style I fill:#fef3c7,stroke:#d97706,color:#111827
```

## Layers

| Layer | Responsibility | Files |
|---|---|---|
| **Presentation** | Server Components check the session and onboarding state before rendering, and redirect when needed. Client Components handle interaction: the onboarding form, fact loading and polling, the avatar fallback. | `app/page.tsx`, `app/onboarding/page.tsx`, `app/dashboard/page.tsx`, `components/*` |
| **API** | Thin Route Handlers: origin check, session check, input parsing, status codes. They never contain business rules. | `app/api/me/movie/route.ts`, `app/api/fact/route.ts`, `lib/http.ts`, `lib/validation.ts` |
| **Business logic** | Onboarding rules and the fact workflow (cache, generation lock, failure handling). Testable on their own, with OpenAI and the clock injectable. | `services/userService.ts`, `services/factService.ts` |
| **Integration** | One module per external system. All are server-only, so credentials never reach the browser. | `auth.ts`, `lib/prisma.ts`, `lib/openai.ts` |

Two rules keep the layers clean:

- **Pages don't call their own API.** A Server Component calls the same service function a Route Handler would, directly on the server.
- **Server Actions are used only for Auth.js sign-in and sign-out.** All application data goes through the REST routes.

## Fact generation flow

What happens when the dashboard asks for a fact (`POST /api/fact`):

```mermaid
sequenceDiagram
    participant C as MovieFact (browser)
    participant R as POST /api/fact
    participant S as factService
    participant D as PostgreSQL
    participant O as OpenAI

    C->>R: POST /api/fact
    R->>R: Origin check, session, favorite movie
    R->>S: getOrCreateFact(userId, movie)
    S->>D: Latest fact for user + movie
    alt Fact is under 60 seconds old
        S-->>R: fresh
    else Stale or missing
        S->>D: Try to take the lock (conditional update, random token)
        alt Another request holds the lock
            S->>D: Read fact + lock state (one RepeatableRead snapshot)
            S-->>R: in_progress (202 if there is no fact yet)
        else Lock acquired
            S->>D: Re-check freshness, check failure cooldown
            S->>O: Generate fact (10s timeout, no retries)
            alt OpenAI succeeds
                S->>D: Save fact + release lock (one transaction, only if token still ours)
                S-->>R: generated
            else OpenAI fails
                S->>D: Record failure time (starts the cooldown)
                S-->>R: fallback (older fact) or unavailable (503)
            end
            S->>D: Release lock if still ours (finally)
        end
    end
    R-->>C: JSON response
    opt Response was 202
        C->>R: Poll GET /api/fact every 2s (read-only, 20s limit)
    end
```

## Data model

```mermaid
erDiagram
    User ||--o{ Account : "signs in with"
    User ||--o{ Session : "has"
    User ||--o{ Fact : "owns"

    User {
        string id PK
        string email UK
        string name
        string image
        varchar favoriteMovie "null = onboarding not done"
        datetime generationLockedUntil "lease expiry"
        string generationLockToken "lease owner"
        datetime generationFailedAt "cooldown start"
    }
    Fact {
        string id PK
        string userId FK
        varchar movieTitle "snapshot at generation"
        string content
        datetime createdAt
    }
    Account {
        string provider PK
        string providerAccountId PK
        string userId FK
    }
    Session {
        string sessionToken UK
        string userId FK
        datetime expires
    }
```

`Fact` has a composite index on `(userId, movieTitle, createdAt)`, matching the cache lookup. Deleting a user cascades to their accounts, sessions, and facts.

The reasoning behind each design choice, the tradeoffs, and the known limitations are in the [README](README.md).