import { expect, test } from "@playwright/test";
import type { ModelComparison, PredictionComparison } from "../src/types";
import { classifierIds, modelLabel } from "../src/utils/models";
import { percent } from "../src/utils/format";

test("renders a shared holdout, grouped bars, ROC and four confusion matrices", async ({ page }) => {
  const response = await page.request.get("/api/v1/models/comparison");
  expect(response.ok()).toBe(true);
  const benchmark: ModelComparison = await response.json();
  expect(benchmark.comparable).toBe(true);
  await page.goto("/models");
  const table = page.getByRole("table", { name: "Métricas comparativas" });
  await expect(table).toBeVisible();
  for (const id of classifierIds) {
    const row = table.getByRole("row", { name: new RegExp(modelLabel(id)) });
    await expect(row).toContainText(percent(benchmark.models[id]!.metrics.recall));
    await expect(page.getByRole("table", { name: modelLabel(id), exact: true })).toBeVisible();
  }
  await expect(page.getByRole("group", { name: "Gráfico de barras agrupadas" })
    .locator(".recharts-bar-rectangle")).toHaveCount(20);
  await expect(page.getByRole("group", { name: "Curvas ROC por modelo" })
    .locator("g.recharts-scatter-line path[d]")).toHaveCount(4);
  await page.getByText("Árbol de decisión · Importancia de variables").click();
  await expect(page.getByRole("heading", { name: "Árbol simplificado" })).toBeVisible();
  await expect(page.getByText("Silueta del K seleccionado")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth,
  )).toBe(true);
});

test("selects and persists a classifier and compares results on the student profile", async ({ page }) => {
  await page.goto("/students/1");
  const select = page.getByLabel("Modelo de clasificación");
  await expect(select).toHaveValue("random_forest");
  await select.selectOption("logistic_regression");
  const pending = page.waitForResponse((response) =>
    response.url().endsWith("/predictions") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Calcular riesgo de deserción" }).click();
  const individual = await pending;
  expect(individual.status()).toBe(201);
  expect(individual.request().postDataJSON()).toEqual({ student_id: 1, model: "logistic_regression" });
  const individualResult = await individual.json();
  await expect(page.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow", String(individualResult.dropout_probability * 100),
  );

  const compared = page.waitForResponse((response) => response.url().endsWith("/predictions/compare"));
  await page.getByRole("button", { name: "Comparar modelos" }).click();
  const response = await compared;
  expect(response.status()).toBe(201);
  const { predictions }: PredictionComparison = await response.json();
  const results = page.getByRole("table", { name: "Resultados por algoritmo" });
  await expect(results.getByRole("row")).toHaveCount(5);
  for (const prediction of predictions) {
    const row = results.getByRole("row", { name: new RegExp(modelLabel(prediction.model)) });
    await expect(row).toContainText(percent(prediction.dropout_probability));
    await expect(row).toContainText(prediction.predicted_label!);
    await expect(row).toContainText(prediction.risk_level);
    await expect(row).toContainText(prediction.model_version);
  }
  await expect(page.getByText(/probabilidades no están calibradas/)).toBeVisible();
});

test("shows comparison loading and unavailable states without a results table", async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/v1/predictions/compare", async (route) => {
    await wait;
    await route.fulfill({
      status: 503,
      json: { error: { code: 503, message: "gradient_boosting no disponible" } },
    });
  });
  await page.goto("/students/1");
  const compare = page.getByRole("button", { name: "Comparar modelos" });
  await compare.click();
  await expect(compare).toBeDisabled();
  await expect(page.getByText("Calculando la comparación…")).toBeVisible();
  release();
  await expect(page.getByRole("alert")).toContainText("Predicción no disponible");
  await expect(page.getByRole("table", { name: "Resultados por algoritmo" })).toHaveCount(0);
  await expect(compare).toBeEnabled();
});
