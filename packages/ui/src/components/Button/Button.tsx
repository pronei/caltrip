import type { ReactNode, ButtonHTMLAttributes, AnchorHTMLAttributes } from "react";
import s from "./Button.module.css";

type Common = {
  /** primary = Caltrain red, the one action that matters on a screen; secondary = outlined; ghost = text on canvas. */
  variant?: "primary" | "secondary" | "ghost";
  /** Height 48 (default) or 40. A 40px button still takes a 44px hit area (the `target` token). */
  size?: "md" | "sm";
  /** Leading or trailing icon, 20px stroke SVG. */
  icon?: ReactNode;
  iconPosition?: "start" | "end";
  children?: ReactNode;
  className?: string;
};
type AsButton = Common & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type AsLink = Common & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };
export type ButtonProps = AsButton | AsLink;

/** The one action on a screen, or its quiet alternatives. Renders a real <button>, or an <a> when `href` is given. */
export function Button(props: ButtonProps) {
  const { variant = "primary", size = "md", icon, iconPosition = "start", children, className, ...rest } = props;
  const cls = [s.root, s[variant], s[size], className].filter(Boolean).join(" ");
  const content = (
    <>
      {icon && iconPosition === "start" ? <span className={s.icon} aria-hidden="true">{icon}</span> : null}
      {children}
      {icon && iconPosition === "end" ? <span className={s.icon} aria-hidden="true">{icon}</span> : null}
    </>
  );
  if ("href" in rest && rest.href !== undefined) {
    const a = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    return <a {...a} className={cls}>{content}</a>;
  }
  const b = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return <button type="button" {...b} className={cls}>{content}</button>;
}
