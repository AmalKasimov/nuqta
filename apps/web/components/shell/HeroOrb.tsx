/** S1: «солнышко» над заголовком — ореол дышит, ядро плавно дрейфует, блик медленно вращается (CSS, только transform/opacity).
 *  active (фокус поля): ореол ярче и расходится кольцо. Под prefers-reduced-motion всё стоит (globals.css). */
export function HeroOrb({ size = 48, active = false }: { size?: number; active?: boolean }) {
  return (
    <span className="nq-orb" data-active={active} style={{ width: size, height: size }} aria-hidden="true">
      <span className="nq-orb-halo" />
      <span className="nq-orb-body">
        {active && <span className="nq-ring absolute inset-0 rounded-full bg-accent" />}
        <span className="nq-orb-core overflow-hidden">
          <span className="nq-orb-sheen" />
        </span>
      </span>
    </span>
  );
}
