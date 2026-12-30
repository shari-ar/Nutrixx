'use client';

import { FOOD_COMPONENTS_V1 } from '@nutrixx/nutrition-engine';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

import { FoodPhoto, FoodPhotoField } from '@/components/food-photo';
import { FoodPicker } from '@/components/food-picker';
import { BrowserStageTwoStore, type FoodChoice } from '@/lib/browser-stage-two';
import { foodComponentDisplayNameV1 } from '@/lib/food-component-presentation';
import { FoodPhotoInputError, readFoodPhoto } from '@/lib/food-photos';

import type { CustomFoodVersionV1 } from '@nutrixx/food-knowledge';

type FoodStore = Pick<
  BrowserStageTwoStore,
  | 'recipeChoices'
  | 'saveCustomFood'
  | 'searchFoods'
  | 'listCustomFoods'
  | 'customFoodHistory'
>;

function matchBasisLabel(value: string): string {
  switch (value) {
    case 'official-crosswalk':
      return 'Official identifier crosswalk';
    case 'source-declared-identifier':
      return 'Identifier declared by the source';
    case 'reviewed-food-identity':
      return 'Reviewed food identity';
    default:
      return value;
  }
}

function evidenceTypeLabel(value: string): string {
  switch (value) {
    case 'external-source':
      return 'External Source';
    case 'model-knowledge':
      return 'Model Knowledge';
    case 'agent-derived':
      return 'Agent-derived';
    default:
      return value;
  }
}

export function FoodWorkspace({ store }: { store?: FoodStore }) {
  const runtime = useMemo<FoodStore>(
    () =>
      store ?? {
        saveCustomFood: (input) =>
          new BrowserStageTwoStore().saveCustomFood(input),
        searchFoods: (query, includeRecipes) =>
          new BrowserStageTwoStore().searchFoods(query, includeRecipes),
        recipeChoices: () => new BrowserStageTwoStore().recipeChoices(),
        listCustomFoods: () => new BrowserStageTwoStore().listCustomFoods(),
        customFoodHistory: (foodId) =>
          new BrowserStageTwoStore().customFoodHistory(foodId),
      },
    [store],
  );
  const [selected, setSelected] = useState<FoodChoice | null>(null);
  const [customFoods, setCustomFoods] = useState<
    readonly CustomFoodVersionV1[]
  >([]);
  const [editing, setEditing] = useState<CustomFoodVersionV1 | null>(null);
  const [history, setHistory] = useState<{
    foodId: string;
    versions: readonly CustomFoodVersionV1[];
  } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [registrySearch, setRegistrySearch] = useState('');

  useEffect(() => {
    void runtime
      .listCustomFoods()
      .then(setCustomFoods)
      .catch(() => {
        setError('Custom foods could not be loaded.');
      });
  }, [runtime]);

  async function saveCustomFood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const nutrients = String(form.get('nutrients') ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [nutrientId = '', amount = '', unit = ''] = line
          .split(',')
          .map((value) => value.trim());
        return {
          nutrientId,
          ...(amount ? { amount } : {}),
          ...(unit ? { unit } : {}),
        };
      });
    const portions = String(form.get('extraPortions') ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [label = '', gramWeight = ''] = line
          .split(',')
          .map((value) => value.trim());
        return { label, gramWeight };
      });
    const price = String(form.get('approximatePriceUsdPer100g') ?? '').trim();
    try {
      const photo = await readFoodPhoto(form);
      await runtime.saveCustomFood({
        ...(editing ? { foodId: editing.foodId } : {}),
        ...(photo === undefined ? {} : { photo }),
        name: String(form.get('name')),
        ...(price
          ? { approximatePriceUsdPer100g: Number(price).toString() }
          : {}),
        preparationState: String(form.get('preparationState')),
        portionLabel: String(form.get('portionLabel')),
        gramWeight: String(form.get('gramWeight')),
        categories: String(form.get('categories') ?? '')
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
        portions,
        nutrients,
      });
      setCustomFoods(await runtime.listCustomFoods());
      setEditing(null);
      setHistory(null);
      setStatus('Custom food version saved locally with explicit provenance.');
      formElement.reset();
    } catch (error) {
      setError(
        error instanceof FoodPhotoInputError
          ? error.message
          : 'The custom food could not be validated or saved.',
      );
    }
  }

  async function openHistory(foodId: string) {
    if (history?.foodId === foodId) {
      setHistory(null);
      return;
    }
    setHistoryLoading(true);
    setError(null);
    try {
      setHistory({ foodId, versions: await runtime.customFoodHistory(foodId) });
    } catch {
      setError('Custom food history could not be opened.');
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-[1.5rem] border border-separator bg-surface/75 p-6">
        <h2 className="text-2xl font-semibold">Search foods</h2>
        <p className="mt-2 text-sm text-muted">
          Results expose source lineage and known-versus-unknown composition.
        </p>
        <div className="mt-5">
          <FoodPicker includeRecipes onSelect={setSelected} store={runtime} />
        </div>
        {selected ? (
          <FoodPhoto
            detail
            photo={selected.photo}
            photoKey={selected.photoKey ?? selected.key}
          />
        ) : null}
        {selected ? (
          <dl className="mt-5 grid gap-3 rounded-xl bg-background/60 p-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Selected food</dt>
              <dd className="font-semibold">{selected.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Default quantity</dt>
              <dd className="font-semibold">{selected.defaultGramWeight} g</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">
                Approximate price (USD / 100 g)
              </dt>
              <dd className="font-semibold">
                {selected.approximatePriceUsdPer100g === undefined
                  ? 'Not set'
                  : `$${selected.approximatePriceUsdPer100g}`}
              </dd>
              {selected.approximatePriceUsdPer100g !== undefined ? (
                <p className="text-xs text-muted">
                  Illustrative estimate, not a live market quote.
                </p>
              ) : null}
            </div>
            <div>
              <dt className="text-xs text-muted">Provenance</dt>
              <dd>{selected.provenance}</dd>
            </div>
            {selected.linkedSources?.length ? (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Linked reference records</dt>
                <dd>
                  <ul className="mt-1 space-y-1">
                    {selected.linkedSources.map((link) => (
                      <li key={link.source}>
                        {link.source} · {matchBasisLabel(link.matchBasis)}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs text-muted">Completeness</dt>
              <dd>{selected.completeness}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Preparation state</dt>
              <dd>{selected.preparationState}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Categories</dt>
              <dd>{selected.categories?.join(', ') || 'Uncategorized'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Portions</dt>
              <dd>
                {selected.portions
                  ?.map(
                    (portion) => `${portion.label}: ${portion.gramWeight} g`,
                  )
                  .join('; ') || '100 g edible portion'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Nutrient composition</dt>
              <dd>
                {selected.nutrients?.length ? (
                  <ul className="mt-2 grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">
                    {selected.nutrients.map((nutrient) => (
                      <li key={nutrient.id ?? nutrient.nutrientId}>
                        <span className="font-medium">
                          {foodComponentDisplayNameV1(
                            nutrient.nutrientId,
                            nutrient.sourceNutrientName,
                          )}
                        </span>
                        : {nutrient.value}
                        {nutrient.source || nutrient.agentProvenance ? (
                          <details className="mt-1 text-xs text-muted">
                            <summary className="cursor-pointer">
                              Source and method
                            </summary>
                            {nutrient.source ? (
                              <span className="mt-1 block">
                                Source: {nutrient.source}
                                {nutrient.sourceNutrientId
                                  ? ` · ${nutrient.sourceNutrientId}`
                                  : ''}
                                {nutrient.sourceNutrientName
                                  ? ` (${nutrient.sourceNutrientName})`
                                  : ''}
                                {nutrient.sourceConfidenceCode
                                  ? ` · Ciqual confidence ${nutrient.sourceConfidenceCode}`
                                  : ''}
                                {nutrient.sourceReference
                                  ? ` · ${nutrient.sourceReference}`
                                  : ''}
                              </span>
                            ) : null}
                            {nutrient.agentProvenance ? (
                              <span className="mt-1 block">
                                Collected by Nutrixx Agent ·{' '}
                                {evidenceTypeLabel(
                                  nutrient.agentProvenance.evidenceType,
                                )}{' '}
                                · {nutrient.agentProvenance.agentId} ·{' '}
                                {nutrient.agentProvenance.model}
                                {nutrient.agentProvenance.sourceTitle
                                  ? ` · ${nutrient.agentProvenance.sourceTitle}`
                                  : ''}
                                {nutrient.agentProvenance.publisher
                                  ? ` · ${nutrient.agentProvenance.publisher}`
                                  : ''}
                                {nutrient.agentProvenance.locator
                                  ? ` · ${nutrient.agentProvenance.locator}`
                                  : ''}
                                {nutrient.agentProvenance.method
                                  ? ` · ${nutrient.agentProvenance.method}`
                                  : ''}
                                {nutrient.agentProvenance.sourceUrl ? (
                                  <>
                                    {' · '}
                                    <a
                                      className="text-accent underline"
                                      href={nutrient.agentProvenance.sourceUrl}
                                      rel="noreferrer"
                                      target="_blank"
                                    >
                                      Open source
                                    </a>
                                  </>
                                ) : null}
                                {nutrient.agentProvenance.knowledgeDescription
                                  ? ` · ${nutrient.agentProvenance.knowledgeDescription}`
                                  : ''}
                                {nutrient.agentProvenance.derivation
                                  ? ` · ${nutrient.agentProvenance.derivation}`
                                  : ''}
                                {nutrient.agentProvenance.inputs?.map(
                                  (input) => (
                                    <span
                                      className="block pl-3"
                                      key={`${input.description}:${input.provenance}`}
                                    >
                                      Input: {input.description} ·{' '}
                                      {input.provenance}
                                    </span>
                                  ),
                                )}
                                {nutrient.agentProvenance.note
                                  ? ` · ${nutrient.agentProvenance.note}`
                                  : ''}
                              </span>
                            ) : null}
                          </details>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  'No nutrient evidence available'
                )}
              </dd>
            </div>
          </dl>
        ) : null}
        {selected?.reference.kind === 'food' &&
        selected.reference.catalogReleaseId === 'user-custom-v1' ? (
          <button
            className="mt-3 text-sm font-semibold text-accent"
            type="button"
            onClick={() => {
              setEditing(
                customFoods.find(
                  (food) =>
                    food.foodId ===
                    (selected.reference.kind === 'food'
                      ? selected.reference.foodId
                      : ''),
                ) ?? null,
              );
            }}
          >
            Edit this custom food
          </button>
        ) : null}
      </section>

      <section className="rounded-[1.5rem] border border-separator bg-surface/75 p-6">
        <h2 className="text-2xl font-semibold">Your custom foods</h2>
        {customFoods.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            Saved custom foods will appear here.
          </p>
        ) : (
          <ul className="mt-5 space-y-3">
            {customFoods.map((food) => (
              <li
                className="rounded-xl border border-separator p-4"
                key={food.foodId}
              >
                <FoodPhoto photo={food.photo} />
                <p className="font-semibold">{food.name}</p>
                <p className="mt-1 text-sm text-muted">
                  Current revision {food.revision}
                </p>
                <button
                  className="mt-3 text-sm font-semibold text-accent"
                  disabled={historyLoading}
                  onClick={() => {
                    openHistory(food.foodId).catch(() => undefined);
                  }}
                  type="button"
                >
                  {history?.foodId === food.foodId
                    ? 'Hide version history'
                    : `View ${food.name} version history`}
                </button>
                {history?.foodId === food.foodId ? (
                  <ol
                    className="mt-4 space-y-3"
                    aria-label={`${food.name} version history`}
                  >
                    {[...history.versions].reverse().map((version) => (
                      <li
                        className="rounded-lg bg-background/60 p-4 text-sm"
                        key={version.revision}
                      >
                        <p className="font-semibold">
                          Revision {version.revision} · {version.name}
                        </p>
                        <p className="mt-1 text-muted">
                          Published{' '}
                          {new Date(version.publishedAt).toLocaleString()} ·{' '}
                          {version.preparationState}
                        </p>
                        <p className="mt-1 text-muted">
                          Portions:{' '}
                          {version.portions
                            .map(
                              (portion) =>
                                `${portion.label}: ${portion.gramWeight} g`,
                            )
                            .join('; ')}
                        </p>
                        <p className="mt-1 text-muted">
                          Categories:{' '}
                          {version.categories?.join(', ') || 'Uncategorized'}
                        </p>
                        <p className="mt-1 text-muted">
                          Approximate price:{' '}
                          {version.approximatePriceUsdPer100g === undefined
                            ? 'Not set'
                            : `$${version.approximatePriceUsdPer100g} / 100 g`}
                        </p>
                        <ul
                          className="mt-2 space-y-1"
                          aria-label={`Revision ${version.revision} nutrients`}
                        >
                          {version.composition.map((nutrient) => (
                            <li key={nutrient.nutrientId}>
                              {foodComponentDisplayNameV1(nutrient.nutrientId)}:{' '}
                              {nutrient.value.state === 'known'
                                ? `${nutrient.value.amount} ${nutrient.value.unit.code} per serving`
                                : 'Unknown'}
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[1.5rem] border border-separator bg-surface/75 p-6">
        <h2 className="text-2xl font-semibold">
          {editing
            ? 'Publish a custom food correction'
            : 'Create a custom food'}
        </h2>
        <p className="mt-2 text-sm text-muted">
          Enter label facts as component ID, amount, unit—one per line. Leave
          amount and unit blank to preserve an explicitly unknown value. A
          measured zero stays zero.
        </p>
        <details className="mt-4 rounded-xl border border-separator p-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            Browse the {FOOD_COMPONENTS_V1.length} recognized food components
          </summary>
          <p className="mt-3 text-muted">
            Copy a component ID and its unit into the nutrient facts field.
            Source data and personal intake references are available only where
            their identities and evidence match.
          </p>
          <label className="mt-3 block font-medium">
            Find a food component
            <input
              className="mt-2 block w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              onChange={(event) => setRegistrySearch(event.target.value)}
              type="search"
              value={registrySearch}
            />
          </label>
          <ul className="mt-3 max-h-64 space-y-2 overflow-auto">
            {FOOD_COMPONENTS_V1.filter((component) => {
              const query = registrySearch.trim().toLowerCase();
              return (
                !query ||
                component.name.toLowerCase().includes(query) ||
                component.accessCode.toLowerCase().includes(query) ||
                component.componentId.includes(query)
              );
            }).map((component) => (
              <li key={component.componentId}>
                {component.name} · {component.category} ·{' '}
                <code>{component.componentId}</code> · {component.unit}
              </li>
            ))}
          </ul>
        </details>
        <form
          key={`${editing?.foodId ?? 'new'}:${editing?.revision ?? 0}`}
          className="mt-5 grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            saveCustomFood(event).catch(() => undefined);
          }}
        >
          <label className="text-sm font-medium">
            Food name
            <input
              required
              className="mt-2 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              name="name"
              defaultValue={editing?.name}
            />
          </label>
          <FoodPhotoField photo={editing?.photo} />
          <label className="text-sm font-medium">
            Approximate price (USD / 100 g)
            <input
              className="mt-2 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              defaultValue={editing?.approximatePriceUsdPer100g}
              min="0"
              name="approximatePriceUsdPer100g"
              step="0.01"
              type="number"
            />
          </label>
          <label className="text-sm font-medium">
            Preparation state
            <input
              required
              className="mt-2 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              defaultValue={editing?.preparationState ?? 'as-sold'}
              name="preparationState"
            />
          </label>
          <label className="text-sm font-medium">
            Portion label
            <input
              required
              className="mt-2 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              defaultValue={editing?.portions[0]?.label ?? '1 serving'}
              name="portionLabel"
            />
          </label>
          <label className="text-sm font-medium">
            Portion weight (g)
            <input
              required
              className="mt-2 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              min="0.01"
              name="gramWeight"
              defaultValue={editing?.portions[0]?.gramWeight}
              step="0.01"
              type="number"
            />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Categories (one per line)
            <textarea
              className="mt-2 min-h-20 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              name="categories"
              defaultValue={editing?.categories?.join('\n')}
            />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Additional portions (label, grams; one per line)
            <textarea
              className="mt-2 min-h-20 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              name="extraPortions"
              defaultValue={editing?.portions
                .slice(1)
                .map((portion) => `${portion.label}, ${portion.gramWeight}`)
                .join('\n')}
              placeholder={'1 cup, 240\n1 tablespoon, 15'}
            />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Nutrient facts
            <textarea
              className="mt-2 min-h-28 w-full rounded-xl border border-separator bg-background/70 px-3 py-2.5"
              name="nutrients"
              defaultValue={editing?.composition
                .map((component) =>
                  component.value.state === 'known'
                    ? `${component.nutrientId}, ${component.value.amount}, ${component.value.unit.code}`
                    : `${component.nutrientId}, ,`,
                )
                .join('\n')}
              placeholder={'nutrient.protein, 5, g\nnutrient.iron, ,'}
            />
          </label>
          <button
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground sm:col-span-2"
            type="submit"
          >
            {editing ? 'Publish food correction' : 'Save custom food'}
          </button>
        </form>
      </section>

      {status ? (
        <p className="rounded-xl bg-success/10 p-4 text-sm" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl bg-danger/10 p-4 text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
