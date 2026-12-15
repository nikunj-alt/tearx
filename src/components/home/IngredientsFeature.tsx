"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { SiteContent } from "@/lib/site-content";
import { ArrowRightIcon } from "@/components/icons";

/**
 * Interactive "4 ingredients" card (replaces the old weather widget).
 * Every word comes from the approved TeaRX deck's ingredient table —
 * role and sourcing only, no invented quantities or live data. Text is
 * admin-editable (Site content → Home sections); the batch facts reuse
 * the editable home stats so the numbers can never drift apart.
 */
export default function IngredientsFeature({
  c,
  priceRange,
}: {
  c: SiteContent;
  /** Live catalogue range from the homepage; null while it is loading. */
  priceRange: string | null;
}) {
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const ingredients = ([1, 2, 3, 4] as const).map((n) => ({
    name: c[`home_ingredient_${n}_name`],
    role: c[`home_ingredient_${n}_role`],
    sourcing: c[`home_ingredient_${n}_sourcing`],
  }));
  const facts = [
    { value: c.home_stat_4_value, label: c.home_stat_4_label },
    { value: c.home_stat_2_value, label: c.home_stat_2_label },
    ...(priceRange ? [{ value: priceRange, label: c.home_stat_3_label }] : []),
  ];
  const current = ingredients[active];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = ingredients.length - 1;
    const next =
      e.key === "ArrowRight" ? (active === last ? 0 : active + 1)
      : e.key === "ArrowLeft" ? (active === 0 ? last : active - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="md:col-span-2 lg:col-span-2 flex flex-col justify-between rounded-3xl bg-leaf-deep p-6 text-white shadow-soft sm:p-7">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200">
          {c.home_ingredients_tag}
        </span>
        <h4 className="mt-1 font-display text-2xl font-bold">{c.home_ingredients_title}</h4>
        <p className="mt-1.5 text-sm leading-relaxed text-white/85">{c.home_ingredients_subtitle}</p>

        <div
          role="tablist"
          aria-label={c.home_ingredients_title}
          onKeyDown={onKeyDown}
          className="mt-5 flex flex-wrap gap-2 sm:grid sm:grid-cols-2"
        >
          {ingredients.map((item, i) => (
            <button
              key={item.name}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`ingredient-tab-${i}`}
              aria-selected={i === active}
              aria-controls="ingredient-panel"
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className={`min-h-11 rounded-full px-4 text-left py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 ${
                i === active
                  ? "bg-white text-[#176B52]"
                  : "border border-white/40 text-white hover:bg-white/10"
              }`}
            >
              <span aria-hidden="true" className={i === active ? "text-tea" : "text-amber-200"}>
                {String(i + 1).padStart(2, "0")}{" "}
              </span>
              {item.name}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id="ingredient-panel"
          aria-labelledby={`ingredient-tab-${active}`}
          className="mt-4 min-h-36 rounded-2xl bg-white/10 p-5"
        >
          <p className="font-display text-lg font-bold">{current.name}</p>
          <dl className="mt-3 space-y-2.5 text-sm leading-relaxed">
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                {c.home_ingredients_role_label}
              </dt>
              <dd className="text-white/90">{current.role}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                {c.home_ingredients_sourcing_label}
              </dt>
              <dd className="text-white/90">{current.sourcing}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-white/20 pt-5">
        <dl className="flex flex-wrap gap-x-6 gap-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col">
              <dt className="order-2 max-w-28 text-[11px] leading-tight text-white/75">{fact.label}</dt>
              <dd className="order-1 font-display text-lg font-bold">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <Link
          href="/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-leaf-deep transition-colors hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        >
          {c.home_ingredients_cta}
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
