// One icon per machine type, used on the booking board, the overview and the operator's job cards.
import { Cog, Scissors, Sprout, Tractor, Truck, Wheat } from 'lucide-react';

type IconProps = { className?: string };

export function MachineIcon({ type, className }: IconProps & { type: string }) {
  switch (type) {
    case 'tractor':
      return <Tractor className={className} aria-hidden />;
    case 'rotavator':
      return <Cog className={className} aria-hidden />;
    case 'seed_drill':
      return <Sprout className={className} aria-hidden />;
    case 'combine_harvester':
      return <Wheat className={className} aria-hidden />;
    case 'straw_reaper':
      return <Scissors className={className} aria-hidden />;
    default:
      return <Truck className={className} aria-hidden />;
  }
}

/** The workshop API sends a type's name ("Combine harvester"); icons and translations go by its key. */
export function machineTypeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_');
}

/** A job card only knows the service, so match its name to the closest machine icon. */
export function ServiceIcon({ service, className }: IconProps & { service: string }) {
  const name = service.toLowerCase();
  if (name.includes('harvest')) return <MachineIcon type="combine_harvester" className={className} />;
  if (name.includes('rotavat') || name.includes('tillage'))
    return <MachineIcon type="rotavator" className={className} />;
  if (name.includes('seed') || name.includes('sowing'))
    return <MachineIcon type="seed_drill" className={className} />;
  if (name.includes('straw') || name.includes('reaper'))
    return <MachineIcon type="straw_reaper" className={className} />;
  return <MachineIcon type="tractor" className={className} />;
}
