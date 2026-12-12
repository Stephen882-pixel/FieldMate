// How our own A2UI components look in the browser. packages/catalog says what they are.
import { createComponentImplementation, type ReactCatalogComponent } from '@a2ui/react';
import { components, type CustomComponent } from '@fieldmate/catalog';
import type { CommissionBucket, Status } from '@fieldmate/shared';
import { BarChart } from '../components/BarChart.tsx';
import { PhotoCapture } from '../components/PhotoCapture.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { kes } from '../format.ts';

type Bar = Pick<CommissionBucket, 'start' | 'end'> & { label: string; value: number };

/**
 * A2UI resolves the bindings first, so `props` holds plain values. For each property that can be
 * bound there is also a setter, which writes to the card's data model.
 * Leaving one of our components out of this object is a type error.
 */
export const ownComponents: Record<CustomComponent, ReactCatalogComponent> = {
  MoneyText: createComponentImplementation(components.MoneyText, ({ props }) => (
    <span className={props.size === 'large' ? 'total' : 'money'}>{kes(props.amount ?? 0)}</span>
  )),

  StatusBadge: createComponentImplementation(components.StatusBadge, ({ props }) => (
    <StatusBadge status={props.status as Status} />
  )),

  BarChart: createComponentImplementation(components.BarChart, ({ props }) => {
    const bars = (props.bars ?? []) as Bar[];
    const selected = props.selected as Bar | null | undefined;
    const index = bars.findIndex(
      (bar) => bar.start === selected?.start && bar.end === selected.end,
    );
    return (
      <BarChart
        bars={bars}
        selected={index === -1 ? null : index}
        onSelect={(i) => {
          // Store the bar first. The action's context reads it from the data model.
          props.setSelected(bars[i]!);
          void props.action?.();
        }}
      />
    );
  }),

  PhotoCapture: createComponentImplementation(components.PhotoCapture, ({ props }) => (
    <PhotoCapture
      label={props.label ?? 'Photo'}
      hasPhoto={props.value !== null && props.value !== undefined && props.value !== ''}
      onUploaded={(id) => props.setValue(id)}
    />
  )),
};
