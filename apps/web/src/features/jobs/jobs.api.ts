// The operator's day: query keys, queries and mutations for jobs, job cards, field cash and diesel fills.
// Everything refreshes on a mutation and on the live job-card.changed event.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FieldCashInput,
  FieldCashItem,
  FuelFillInput,
  FuelFillItem,
  JobCardDisputeInput,
  JobCardFinishInput,
  JobCardItem,
  JobCardPhotoItem,
  JobCardStartInput,
  OperatorJob,
  PageResult,
} from '@dharti/shared';
import { deleteRequest, getJson, postForm, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export const JOBS_PAGE_SIZE = 20;
/** One operator has a handful of jobs a day, so the job screen reads the whole day in one request. */
export const WHOLE_DAY = 100;

export type JobFilters = { date?: string | undefined; page: number; pageSize: number };

export const jobKeys = {
  all: ['jobs'] as const,
  list: (filters: JobFilters) => [...jobKeys.all, 'list', filters] as const,
  card: (id: number) => [...jobKeys.all, 'card', id] as const,
  photos: (id: number) => [...jobKeys.all, 'photos', id] as const,
};

/** One page of the operator's jobs for a day (today when no date is given), earliest first. */
export function useJobs(filters: JobFilters) {
  return useQuery({
    queryKey: jobKeys.list(filters),
    queryFn: () => getJson<PageResult<OperatorJob>>(`/jobs${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useJobCard(id: number | null) {
  return useQuery({
    queryKey: jobKeys.card(id ?? 0),
    queryFn: () => getJson<JobCardItem>(`/job-cards/${id}`),
    enabled: id !== null,
  });
}

function useRefreshJobs() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: jobKeys.all });
}

export function useStartJob() {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: (input: JobCardStartInput) => postJson<JobCardItem>('/job-cards', input),
    onSuccess: refresh,
  });
}

export function useFinishJob(cardId: number) {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: (input: JobCardFinishInput) => postJson<JobCardItem>(`/job-cards/${cardId}/finish`, input),
    onSuccess: refresh,
  });
}

/** The address of one photo's picture; the browser loads it with the session cookie. */
export const photoUrl = (cardId: number, photoId: number) =>
  `/api/job-cards/${cardId}/photos/${photoId}/file`;

/** The photos of one job card, oldest first (a card holds at most MAX_JOB_PHOTOS, so one page is all of them). */
export function useJobPhotos(cardId: number | null) {
  return useQuery({
    queryKey: jobKeys.photos(cardId ?? 0),
    queryFn: () => getJson<PageResult<JobCardPhotoItem>>(`/job-cards/${cardId}/photos`),
    enabled: cardId !== null,
  });
}

/** Sends one photo. The card is refreshed too, because its photo count and its evidence change. */
export function useUploadPhoto(cardId: number) {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('photo', file);
      return postForm<JobCardPhotoItem>(`/job-cards/${cardId}/photos`, form);
    },
    onSuccess: refresh,
  });
}

/** Removes one photo. The card is refreshed too, because its photo count and its evidence change. */
export function useRemovePhoto(cardId: number) {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: (photoId: number) => deleteRequest(`/job-cards/${cardId}/photos/${photoId}`),
    onSuccess: refresh,
  });
}

export function useConfirmJob(cardId: number) {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: () => postJson<JobCardItem>(`/job-cards/${cardId}/confirm`, {}),
    onSuccess: refresh,
  });
}

export function useDisputeJob(cardId: number) {
  const refresh = useRefreshJobs();
  return useMutation({
    mutationFn: (input: JobCardDisputeInput) => postJson<JobCardItem>(`/job-cards/${cardId}/dispute`, input),
    onSuccess: refresh,
  });
}

export function useRecordCash() {
  return useMutation({
    mutationFn: (input: FieldCashInput) => postJson<FieldCashItem>('/field-cash', input),
  });
}

export function useLogFuel() {
  return useMutation({
    mutationFn: (input: FuelFillInput) => postJson<FuelFillItem>('/fuel', input),
  });
}
