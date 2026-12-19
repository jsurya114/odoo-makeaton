// Villages from OpenStreetMap, listed under our own villages in the village picker. Picking one in our
// districts saves it as a village and hands it to the form; places elsewhere are shown but can't be picked.
import { useTranslation } from 'react-i18next';
import type { PlaceSuggestion, VillageItem } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import { useAddVillage, usePlaceLookup } from '../farmers.api';

type PlaceSuggestionsProps = {
  /** The debounced search text, at least two letters. */
  search: string;
  onPick: (village: VillageItem) => void;
};

function areaLine(place: Pick<PlaceSuggestion, 'districtName' | 'stateName'>): string {
  return [place.districtName, place.stateName].filter(Boolean).join(', ');
}

export function PlaceSuggestions({ search, onPick }: PlaceSuggestionsProps) {
  const { t } = useTranslation();
  const lookup = usePlaceLookup(search);
  const addVillage = useAddVillage();

  async function pick(place: Omit<PlaceSuggestion, 'districtId'>, districtId: number) {
    try {
      onPick(
        await addVillage.mutateAsync({
          name: place.name,
          districtId,
          latitude: place.latitude,
          longitude: place.longitude,
        }),
      );
    } catch {
      // The error is shown from the mutation's state below, under the list.
    }
  }

  const unavailable = lookup.isError || lookup.data?.available === false;
  const addError =
    addVillage.error instanceof ApiError ? addVillage.error.message : addVillage.error && t('common.error');

  return (
    <>
      <li className="px-3 pt-2 text-xs font-medium uppercase tracking-wide text-muted">
        {t('villages.fromMap')}
      </li>
      {lookup.isPending && <li className="px-3 text-sm text-muted">{t('villages.mapSearching')}</li>}
      {unavailable && <li className="px-3 text-sm text-muted">{t('villages.mapUnavailable')}</li>}
      {lookup.data?.available && lookup.data.items.length === 0 && (
        <li className="px-3 text-sm text-muted">{t('villages.mapNone')}</li>
      )}
      {lookup.data?.items.map(({ districtId, ...place }) => (
        <li key={place.key}>
          {districtId === null ? (
            // Not a button, so arrow keys skip it: a field's bigha size needs one of our districts.
            <p className="min-h-11 px-3 py-2 text-sm text-muted">
              {place.name}
              <span> · {areaLine(place)}</span>
              <span className="block text-xs">{t('villages.outsideArea')}</span>
            </p>
          ) : (
            <button
              type="button"
              disabled={addVillage.isPending}
              className="min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-brand-50 disabled:opacity-60"
              onClick={() => pick(place, districtId)}
            >
              {place.name}
              <span className="text-muted"> · {areaLine(place)}</span>
            </button>
          )}
        </li>
      ))}
      {addVillage.isPending && <li className="px-3 text-sm text-muted">{t('villages.adding')}</li>}
      {addError && (
        <li role="alert" className="px-3 text-sm text-danger">
          {addError}
        </li>
      )}
      {lookup.data?.available && (
        <li className="px-3 pb-1 text-xs text-muted">{t('villages.attribution')}</li>
      )}
    </>
  );
}
