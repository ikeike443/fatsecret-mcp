// food_entries.*, food_entry.*, foods.get_favorites/get_most_eaten/
// get_recently_eaten — Signed & Delegated, operate on the authenticated
// FatSecret user's own food diary. See lib/fatsecret/oauth1.ts.
//
// food_entries.get and food_entry.create are confirmed live. food_entry.edit
// follows FatSecret's documented method description, but neither a successful
// edit nor a successful food_entry.delete has been confirmed yet — see
// README's manual-verification checklist.
import { fatsecretDelegatedRequest } from "./oauth1";
import { asArray, toFoodSearchResult, type RawFoodSearchItem } from "./foods";
import { toFatSecretDate } from "./date";

// --- food_entries.get --------------------------------------------------

interface RawFoodEntry {
  food_entry_id: string;
  food_entry_name: string;
  food_id: string;
  serving_id: string;
  number_of_units: string;
  meal: string;
  date_int: string;
  calories?: string;
  carbohydrate?: string;
  protein?: string;
  fat?: string;
}

interface RawFoodEntriesGetResponse {
  // FatSecret's XML-ism: an empty day comes back as "" (empty string)
  // rather than an absent/empty-array key.
  food_entries: { food_entry?: RawFoodEntry | RawFoodEntry[] } | "";
}

function toFoodEntry(e: RawFoodEntry) {
  const num = (v: string | undefined) => (v === undefined ? null : Number(v));
  return {
    foodEntryId: e.food_entry_id,
    name: e.food_entry_name,
    foodId: e.food_id,
    servingId: e.serving_id,
    numberOfUnits: Number(e.number_of_units),
    meal: e.meal,
    dateDaysSinceEpoch: Number(e.date_int),
    calories: num(e.calories),
    carbohydrateG: num(e.carbohydrate),
    proteinG: num(e.protein),
    fatG: num(e.fat),
  };
}

export async function getFoodDiary(date?: string) {
  const data = await fatsecretDelegatedRequest<RawFoodEntriesGetResponse>(
    "food_entries.get",
    { date: toFatSecretDate(date) }
  );
  if (data.food_entries === "") return { entries: [] };
  return { entries: asArray(data.food_entries.food_entry).map(toFoodEntry) };
}

// --- foods.get_favorites / get_most_eaten / get_recently_eaten ---------

interface RawCompactFoodsResponse {
  foods_favorite?: { food?: RawFoodSearchItem | RawFoodSearchItem[] } | "";
  foods_most_eaten?: { food?: RawFoodSearchItem | RawFoodSearchItem[] } | "";
  foods_recently_eaten?:
    | { food?: RawFoodSearchItem | RawFoodSearchItem[] }
    | "";
}

export async function getFavoriteFoods() {
  const data = await fatsecretDelegatedRequest<RawCompactFoodsResponse>(
    "foods.get_favorites",
    {}
  );
  const wrapper = data.foods_favorite;
  return { foods: wrapper === "" || !wrapper ? [] : asArray(wrapper.food).map(toFoodSearchResult) };
}

export async function getMostEatenFoods(meal?: string) {
  const data = await fatsecretDelegatedRequest<RawCompactFoodsResponse>(
    "foods.get_most_eaten",
    { meal }
  );
  const wrapper = data.foods_most_eaten;
  return { foods: wrapper === "" || !wrapper ? [] : asArray(wrapper.food).map(toFoodSearchResult) };
}

export async function getRecentlyEatenFoods(meal?: string) {
  const data = await fatsecretDelegatedRequest<RawCompactFoodsResponse>(
    "foods.get_recently_eaten",
    { meal }
  );
  const wrapper = data.foods_recently_eaten;
  return { foods: wrapper === "" || !wrapper ? [] : asArray(wrapper.food).map(toFoodSearchResult) };
}

// --- food_entry.create / .edit / .delete --------------------------------

export interface FoodDiaryEntryInput {
  foodId: string;
  /** Diary label. FatSecret requires it; it does not derive it from foodId. */
  foodName: string;
  servingId: string;
  /**
   * Amount in the serving's own unit, sent unconverted as number_of_units:
   * one serving with numberOfUnits 100 is 100, not 1. Same scale as numberOfUnits above.
   */
  quantity: number;
  meal: "breakfast" | "lunch" | "dinner" | "other";
  date?: string;
}

/** food_entry.edit can change only these — not the food itself or the date. */
export type FoodDiaryEntryUpdate = Partial<
  Pick<FoodDiaryEntryInput, "foodName" | "servingId" | "quantity" | "meal">
>;

// FatSecret wraps the created entry's id as { value: "..." } in some
// documented examples and as a bare string in others — accept both so a
// real response either way is handled instead of silently producing
// `undefined`.
function unwrapId(value: string | { value: string }): string {
  return typeof value === "string" ? value : value.value;
}

interface RawFoodEntryCreateResponse {
  food_entry_id: string | { value: string };
}

export async function createFoodDiaryEntry(input: FoodDiaryEntryInput) {
  const data = await fatsecretDelegatedRequest<RawFoodEntryCreateResponse>(
    "food_entry.create",
    {
      food_id: input.foodId,
      food_entry_name: input.foodName,
      serving_id: input.servingId,
      number_of_units: input.quantity,
      meal: input.meal,
      date: toFatSecretDate(input.date),
    }
  );
  return { foodEntryId: unwrapId(data.food_entry_id) };
}

// Unlike create, edit's documented response is { success: { value: "1" } }
// with no entry id, so the caller's own id is echoed back.
export async function updateFoodDiaryEntry(
  foodEntryId: string,
  input: FoodDiaryEntryUpdate
) {
  await fatsecretDelegatedRequest<unknown>("food_entry.edit", {
    food_entry_id: foodEntryId,
    food_entry_name: input.foodName,
    serving_id: input.servingId,
    number_of_units: input.quantity,
    meal: input.meal,
  });
  return { updated: true, foodEntryId };
}

export async function deleteFoodDiaryEntry(foodEntryId: string) {
  await fatsecretDelegatedRequest<unknown>("food_entry.delete", {
    food_entry_id: foodEntryId,
  });
  return { deleted: true, foodEntryId };
}
