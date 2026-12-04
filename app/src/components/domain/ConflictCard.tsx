import { cn } from '@/lib/cn';
import { Avatar, Button, Icon } from '@/components/ui';
import { formatRange } from '@/lib/date';
import type { ConflictSegment } from '@/domain/conflict';
import type { AppSettings, Employee } from '@/domain/types';

interface ConflictCardProps {
  segment: ConflictSegment;
  employeeById: Map<string, Employee>;
  settings: AppSettings;
  onView?: () => void;
  onViewTimeline?: () => void;
}

export function ConflictCard({ segment, employeeById, settings, onView, onViewTimeline }: ConflictCardProps) {
  const people = segment.employeeIds.map((id) => ({
    id,
    emp: employeeById.get(id),
    name: employeeById.get(id)?.name ?? '（已移除同事）',
    seed: employeeById.get(id)?.colorSeed ?? 0,
  }));
  const over = segment.peak > settings.overlapThreshold;
  const overBy = segment.peak - settings.overlapThreshold;

  return (
    <div className={cn('conflict-card', over ? 'conflict-card--over' : 'conflict-card--at')}>
      <div className="conflict-card__head">
        <div className="conflict-card__title-group">
          <span className={cn('conflict-card__dot', over ? 'is-over' : 'is-at')} aria-hidden />
          <span className="conflict-card__range tnum">{formatRange(segment.startDate, segment.endDate, 'md')}</span>
        </div>
        <span className={cn('conflict-card__badge', over ? 'is-over' : 'is-at')}>
          <Icon name="warning" size={13} />
          {over
            ? `${segment.peak} 人同休（超標 +${overBy}）`
            : `${segment.peak}/${settings.overlapThreshold} 人（已滿額）`}
        </span>
      </div>

      <div className="conflict-card__people">
        {people.map((p) => (
          <span key={p.id} className="conflict-card__person">
            <Avatar name={p.name} seed={p.seed} size={20} />
            <span>{p.name}</span>
          </span>
        ))}
      </div>

      <div className="conflict-card__foot">
        <span className="conflict-card__meta">影響 {segment.workdayCount} 個工作天</span>
        <div className="conflict-card__actions">
          {onViewTimeline ? (
            <Button variant="ghost" size="sm" onClick={onViewTimeline}>
              時間軸
            </Button>
          ) : null}
          {onView ? (
            <Button variant="ghost" size="sm" iconRight="chevronRight" onClick={onView}>
              月曆定位
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
