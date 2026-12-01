import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHealth, getModelAvailability, getModelComparison, getModels, getSummary } from "../api/analytics";
import { assignCluster, getClusters } from "../api/clusters";
import { comparePredictions, createPrediction, getPrediction } from "../api/predictions";
import type { ClassifierId } from "../utils/models";
import { getStudent } from "../api/students";
export const useStudent = (id: number) =>
  useQuery({
    queryKey: ["student", id],
    queryFn: () => getStudent(id),
    enabled: id > 0,
  });
export const useSummary = () =>
  useQuery({ queryKey: ["summary"], queryFn: getSummary });
export const useModels = () =>
  useQuery({ queryKey: ["models"], queryFn: getModels });
export const useModelAvailability = () =>
  useQuery({ queryKey: ["model-availability"], queryFn: getModelAvailability });
export const useModelComparison = () =>
  useQuery({ queryKey: ["model-comparison"], queryFn: getModelComparison });
export const useClusters = () =>
  useQuery({ queryKey: ["clusters"], queryFn: getClusters });
export const useHealth = () =>
  useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval: 30000,
  });
const predictionKey = (id: number | null, model?: string) =>
  ["prediction", id, model ?? null];
export const usePrediction = (id: number, model?: ClassifierId) =>
  useQuery({
    queryKey: predictionKey(id, model),
    queryFn: () => getPrediction(id, model),
    enabled: id > 0,
    retry: false,
  });
export function useInference(model?: ClassifierId) {
  const cache = useQueryClient();
  const prediction = useMutation({
    mutationFn: (id: number) => createPrediction(id, model),
    onMutate: async (id) => {
      await cache.cancelQueries({ queryKey: ["prediction", id] });
    },
    onSuccess: (data) => {
      cache.setQueryData(predictionKey(data.student_id, data.model), data);
      cache.setQueryData(predictionKey(data.student_id), data);
      void cache.invalidateQueries({
        queryKey: ["prediction", data.student_id],
      });
      void cache.invalidateQueries({ queryKey: ["summary"] });
    },
  });
  const cluster = useMutation({
    mutationFn: assignCluster,
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["summary"] });
    },
  });
  return { prediction, cluster };
}
export function useComparePredictions() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: comparePredictions,
    onSuccess: ({ student_id, predictions }) => {
      for (const result of predictions) {
        cache.setQueryData(predictionKey(student_id, result.model), result);
      }
      void cache.invalidateQueries({ queryKey: ["prediction", student_id] });
      void cache.invalidateQueries({ queryKey: ["summary"] });
    },
  });
}
