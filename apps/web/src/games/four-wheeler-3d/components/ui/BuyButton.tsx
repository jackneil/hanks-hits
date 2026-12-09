"use client";

/**
 * A Buy button that always answers (lib/buyFeedback.ts). When `blocked`
 * holds a reason, it looks greyed out and a tap shows that reason in the
 * game's message toast instead of buying; otherwise a tap buys. Never
 * `disabled`, because a disabled button eats the tap and says nothing.
 */
import type { ButtonHTMLAttributes } from "react";
import { useFourWheeler3dStore } from "../../lib/store";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled"> & {
  /** Why it can't buy right now, or null / false when it can. */
  blocked?: string | null | false;
  onBuy: () => void;
};

export function BuyButton({ blocked, onBuy, className, type = "button", ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      className={[className, blocked ? "fw-cant-buy" : ""].filter(Boolean).join(" ") || undefined}
      aria-disabled={blocked ? true : undefined}
      onClick={() => {
        if (blocked) useFourWheeler3dStore.getState().setHint(blocked);
        else onBuy();
      }}
    />
  );
}

export default BuyButton;
