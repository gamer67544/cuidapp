export type OrvenOrbState = 'idle' | 'listening' | 'thinking' | 'loading_voice' | 'speaking';
export type OrvenOrbStyle = 'orbe' | 'galaxia' | 'onda';

interface OrvenOrbProps {
  state: OrvenOrbState;
  styleVariant?: OrvenOrbStyle;
  compact?: boolean;
  onClick?: () => void;
  label?: string;
  modelBadge?: string;
}

const STATE_LABELS: Record<OrvenOrbState, string> = {
  idle: 'Listo para ayudarte',
  listening: 'Escuchando tu voz...',
  thinking: 'Pensando...',
  loading_voice: 'Preparando voz realista...',
  speaking: 'Orven IA hablando...',
};

export function OrvenOrb({
  state,
  styleVariant = 'orbe',
  compact = false,
  onClick,
  label,
  modelBadge,
}: OrvenOrbProps) {
  const sizeClass = compact ? 'w-14 h-14' : 'w-28 h-28 sm:w-32 sm:h-32';
  const coreClass = compact ? 'w-9 h-9' : 'w-16 h-16 sm:w-20 sm:h-20';
  const diamondCoreClass = compact ? 'w-8 h-8' : 'w-12 h-12 sm:w-14 sm:h-14';
  const showBars = state === 'speaking' || state === 'listening';

  const statusText =
    label ||
    (state === 'thinking' && modelBadge
      ? `${modelBadge} pensando...`
      : STATE_LABELS[state]);

  return (
    <div className={`flex flex-col items-center justify-center select-none ${compact ? 'gap-0' : 'gap-2.5'}`}>
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        aria-label={statusText}
        className={`orven-orb-stage orven-orb--${state} relative ${sizeClass} grid place-items-center rounded-full focus:outline-none ${
          onClick ? 'cursor-pointer active:scale-95 transition-transform' : 'cursor-default'
        }`}
      >
        {styleVariant === 'galaxia' ? (
          <>
            <span className="orven-galaxia-nebula" aria-hidden="true" />
            <span className="orven-galaxia-ring orven-galaxia-ring--1" aria-hidden="true" />
            <span className="orven-galaxia-ring orven-galaxia-ring--2" aria-hidden="true" />
            <span className="orven-galaxia-ring orven-galaxia-ring--3" aria-hidden="true" />
            <span className="orven-galaxia-stars" aria-hidden="true">
              <span className="orven-galaxia-star w-1.5 h-1.5 top-1 left-[24%]" />
              <span className="orven-galaxia-star w-1 h-1 top-[20%] right-1" />
              <span className="orven-galaxia-star w-1.5 h-1.5 bottom-2 left-[18%]" />
              <span className="orven-galaxia-star w-1 h-1 bottom-[14%] right-[22%]" />
            </span>
            <span
              className={`orven-galaxia-core relative ${diamondCoreClass} grid place-items-center`}
              aria-hidden="true"
            />
            {showBars && (
              <span
                className={`orven-eq absolute inset-0 m-auto ${compact ? 'orven-eq--compact' : ''}`}
                aria-hidden="true"
              >
                <span className="orven-eq-bar" />
                <span className="orven-eq-bar" />
                <span className="orven-eq-bar" />
                <span className="orven-eq-bar" />
                <span className="orven-eq-bar" />
              </span>
            )}
          </>
        ) : styleVariant === 'onda' ? (
          <>
            <span className="orven-onda-ripple" aria-hidden="true" />
            <span className="orven-onda-ripple orven-onda-ripple--2" aria-hidden="true" />
            <span className="orven-onda-blob orven-onda-blob--a" aria-hidden="true" />
            <span className="orven-onda-blob orven-onda-blob--b" aria-hidden="true" />
            <span
              className="orven-onda-blob orven-onda-blob--c grid place-items-center"
              aria-hidden="true"
            >
              {showBars ? (
                <span className={`orven-eq ${compact ? 'orven-eq--compact' : ''}`}>
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                </span>
              ) : (
                <span className="orven-orb-spark" />
              )}
            </span>
          </>
        ) : (
          <>
            {/* Outer aura glow */}
            <span className="orven-orb-aura" aria-hidden="true" />

            {/* Concentric sonar rings */}
            <span className="orven-orb-ring orven-orb-ring--1" aria-hidden="true" />
            <span className="orven-orb-ring orven-orb-ring--2" aria-hidden="true" />

            {/* Dual spinning plasma arcs */}
            <span className="orven-orb-arc orven-orb-arc--a" aria-hidden="true" />
            <span className="orven-orb-arc orven-orb-arc--b" aria-hidden="true" />

            {/* Orbiting spark nodes */}
            <span className="orven-orb-orbit" aria-hidden="true">
              <span className="orven-orb-dot orven-orb-dot--1" />
              <span className="orven-orb-dot orven-orb-dot--2" />
            </span>

            {/* Luminous glass core */}
            <span className={`orven-orb-core relative ${coreClass} rounded-full grid place-items-center`}>
              {showBars ? (
                <span className={`orven-eq ${compact ? 'orven-eq--compact' : ''}`} aria-hidden="true">
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                  <span className="orven-eq-bar" />
                </span>
              ) : (
                <span className="orven-orb-spark" aria-hidden="true" />
              )}
            </span>
          </>
        )}
      </button>

      {!compact && (
        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide text-[#c8f9dc]">
          <span
            className={`w-2 h-2 rounded-full transition-colors ${
              state === 'listening'
                ? 'bg-[#00ff88] animate-ping'
                : state === 'thinking' || state === 'loading_voice'
                  ? 'bg-cyan-300 animate-pulse'
                  : state === 'speaking'
                    ? 'bg-[#00e676] animate-pulse'
                    : 'bg-[#00c853]'
            }`}
          />
          <span>{statusText}</span>
        </div>
      )}
    </div>
  );
}
