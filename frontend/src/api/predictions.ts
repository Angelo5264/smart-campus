import { client } from "./client";
import * as validate from "./validate";
import type { ClassifierId } from "../utils/models";

export const getPrediction = async (id: number, model?: ClassifierId) =>
  validate.prediction((await client.get(`/predictions/${id}`, {
    params: model ? { model } : undefined,
  })).data);

export const createPrediction = async (id: number, model?: ClassifierId) =>
  validate.prediction(
    (await client.post("/predictions", { student_id: id, ...(model && { model }) })).data,
  );

export const comparePredictions = async (id: number) =>
  validate.predictionComparison(
    (await client.post("/predictions/compare", { student_id: id })).data,
  );
