"use client";

import { motion, useReducedMotion } from "framer-motion";
import { GithubLogo } from "@/core/ui/icons";

const REPO_URL = "https://github.com/korayda4/WatchParty";
const EASE = [0.22, 1, 0.36, 1] as const;

const ITEMS = [{ label: "Birlikte izle" }, { label: "Sesli sohbet" }, { label: "Açık kaynak", href: REPO_URL }] as const;

/** "Birlikte izle · Sesli sohbet · Açık kaynak": words rise in one by one, light sweeps across them, hover lifts them. */
export function FeaturePills() {
  const still = useReducedMotion();

  return (
    <ul className="mt-5 flex flex-nowrap items-center justify-center gap-x-1.5 text-[13px] whitespace-nowrap sm:mt-6 sm:gap-x-3 sm:text-base">
      {ITEMS.map((item, i) => {
        const href = "href" in item ? item.href : undefined;
        const body = (
          <motion.span
            className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 ${href ? "cursor-pointer" : "cursor-default select-none"}`}
            whileHover={still ? undefined : { y: -2, scale: 1.04 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
          >
            {href && <GithubLogo className="size-4 text-muted" />}
            <span className="shimmer-text" style={{ animationDelay: `${i * 0.7}s` }}>
              {item.label}
            </span>
          </motion.span>
        );
        return (
          <li key={item.label} className="flex items-center gap-1.5 sm:gap-3">
            {i > 0 && <span aria-hidden className="size-1 rounded-full bg-subtle/70" />}
            <motion.span
              initial={still ? false : { opacity: 0, y: 14, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ delay: 1.5 + i * 0.14, duration: 0.6, ease: EASE }}
            >
              {href ? (
                <a href={href} target="_blank" rel="noreferrer" className="rounded-md">
                  {body}
                </a>
              ) : (
                body
              )}
            </motion.span>
          </li>
        );
      })}
    </ul>
  );
}
