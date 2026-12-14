import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "outline" | "ghost";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary:
    "bg-leaf-deep text-white hover:bg-sprout-dark border border-transparent shadow-[inset_0_1px_0_rgb(255_255_255/0.16)] transition-[background-color,transform,box-shadow] duration-200 [transition-timing-function:var(--ease-out)] hover:-translate-y-0.5 hover:shadow-natural active:scale-[0.97]",
  outline:
    "border border-leaf-deep/25 text-leaf-deep hover:border-leaf-deep/60 hover:bg-white/60 transition-[background-color,border-color,transform] duration-200 [transition-timing-function:var(--ease-out)] active:scale-[0.97]",
  ghost: "text-moss hover:bg-white/50 hover:text-leaf-deep",
};

const sizes: Record<Size, string> = {
  sm: "h-10 px-5 text-sm",
  md: "h-12 px-7 text-sm font-medium",
  lg: "h-14 px-9 text-base font-medium",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  children: ReactNode;
}

export default function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tea disabled:cursor-not-allowed disabled:opacity-50 ${
        variants[variant]
      } ${sizes[size]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
