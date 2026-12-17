import { useMessages } from '../../i18n/react';
import { WRAP_MAX, WRAP_MIN, type Adjusting } from '../../layout/look-adjust';
import { ASPECT_MAX, ASPECT_MIN } from '../../layout/spacing';

/** How long the wheel's setting stays on screen after the last turn. */
export const HUD_TIME = 1200;

/** Where the wheel has put the setting, while it turns: the controls themselves are hidden. */
export function AdjustHud({ adjusting }: { adjusting: Adjusting }) {
  const m = useMessages();
  const aspect = adjusting.kind === 'aspect';
  const [min, max] = aspect ? [ASPECT_MIN, ASPECT_MAX] : [WRAP_MIN, WRAP_MAX];
  const ratio = (adjusting.value - min) / (max - min);
  return (
    <div className="adjust-hud" aria-hidden="true">
      <span className="hud-name">{aspect ? m.hud.wide : m.hud.wrap(adjusting.value)}</span>
      <span className="hud-track">
        {aspect && <span className="hud-middle" />}
        <span className="hud-thumb" style={{ left: `${ratio * 100}%` }} />
      </span>
      <span className="hud-name">{aspect ? m.hud.tall : ''}</span>
    </div>
  );
}
