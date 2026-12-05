"use client";

import { useState } from "react";
import Image from "next/image";

type AvatarProps = {
    name: string | null | undefined;
    email: string | null | undefined;
    image: string | null | undefined;
};

// First letters of the first two words of the name, or the first letter of the email.
function getInitials(name: AvatarProps["name"], email: AvatarProps["email"]): string {
    const source = name?.trim() || email?.trim() || "";
    if (!source) return "?";
    const words = source.split(/\s+/);
    const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0][0];
    return letters.toUpperCase();
}

export default function Avatar({ name, email, image }: AvatarProps) {
    const [imageFailed, setImageFailed] = useState(false);
    if (image && !imageFailed) {
        return (
            <Image
                src={image}
                alt=""
                width={64}
                height={64}
                className="h-16 w-16 rounded-full object-cover"
                onError={() => setImageFailed(true)}
            />
        );
    }
    return (
        <div
            aria-hidden="true"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-200 text-xl font-semibold text-zinc-700"
        >
            {getInitials(name, email)}
        </div>
    );
}