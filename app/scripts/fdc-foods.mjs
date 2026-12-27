// USDA FoodData Central (public domain, CC0) → src/data/refs/commonFoods.ts. No key and no run-time calls: it reads the two
// JSON files from https://fdc.nal.usda.gov/download-datasets (FNDDS survey foods 2024-10-31 and SR Legacy 2018-04).
//   node scripts/fdc-foods.mjs surveyDownload.json FoodData_Central_sr_legacy_food_json_2018-04.json
// The names, search words and ingredient aliases below are RAHASYA's; every number is copied from USDA.
import { readFileSync, writeFileSync } from "node:fs";

const [surveyFile, legacyFile] = process.argv.slice(2);
if (!surveyFile || !legacyFile) throw new Error("usage: node scripts/fdc-foods.mjs <survey json> <sr legacy json>");
const load = (f) => new Map(Object.values(JSON.parse(readFileSync(f, "utf8")))[0].map((x) => [x.fdcId, x]));
const survey = load(surveyFile);
const legacy = load(legacyFile);

/** id | fdcId | name | other words people use */
const FOODS = `
idli|2708346|Idli|idly
dosa|2708347|Plain dosa|dosai sada
masala_dosa|2709129|Dosa with filling|masala dosa
vada|2709130|Vada|medu vada wada
upma|2709128|Upma|uppittu
roti|2707713|Chapati or roti|chapathi chappati phulka
paratha|2707715|Paratha|parantha
puri|2707714|Puri|poori
naan|2707613|Naan|nan
rice|2708403|Cooked white rice|chawal anna steamed
khichdi|2709029|Rice with lentils|khichdi pongal bisi bele bath
veg_biryani|2708985|Vegetable biryani|pulao
chicken_biryani|2706538|Chicken biryani|
meat_biryani|2706490|Mutton biryani|meat
dal|2707427|Dal|sambar lentil
dal_curry|2707431|Lentil curry|dal tadka
dal_rice|2707432|Lentil curry with rice|dal chawal sambar rice
chole|2707415|Chickpeas, cooked with fat|chole chana
veg_curry|2710067|Vegetable curry|sabzi palya korma
palak_paneer|2709631|Palak paneer|
paneer|2705740|Paneer|cottage cheese
chicken_curry|2706437|Chicken curry|
fish_curry|2706460|Fish curry|
samosa|2708730|Samosa|
pakora|2710066|Pakora|bhajji bajji bonda
french_fries|2709456|French fries|finger chips
veg_chow_mein|2710069|Vegetable chow mein|hakka noodles
spring_roll|2708700|Vegetable spring roll|egg roll
momo|2708344|Vegetable dumpling|momo steamed
omelette|2707200|Omelette, made with oil|omelet egg bhurji
boiled_egg|2707154|Boiled egg|anda
curd|2705418|Plain curd|dahi yogurt yoghurt
milk|2705385|Whole milk|doodh haalu
chai|2710506|Tea with milk|chai
barfi|2705700|Barfi|burfi
firni|2705686|Firni|phirni kheer payasam
chutney|2709309|Sweet chutney|
white_bread|2707598|White bread|
cake|2707895|Plain cake|sponge cupcake
doughnut|2708062|Doughnut|donut
puff|2708053|Puff pastry|khari
popcorn|2708216|Popcorn|
ice_cream|2705629|Ice cream|
coconut_water|2707572|Tender coconut water|elaneer nariyal pani
lemonade|2710570|Sweet lime water|lemonade nimbu pani sharbat
banana|2709224|Banana|kela balehannu
mango|2709242|Mango|aam mavinahannu
`;
/** id | fdcId | words in an ingredient list (longest match wins); "staple" = also sold alone, so it can stand for a pack */
const INGREDIENTS = `
maida|169761|refined wheat flour, maida, wheat flour, enriched wheat flour, all purpose flour|staple
atta|168893|whole wheat flour, atta, whole wheat, wholewheat flour, wheat|staple
semolina|168933|semolina, sooji, suji, rava, rawa|staple
rice_flour|169714|rice flour|staple
starch|169698|corn starch, cornstarch, corn flour, starch, modified starch, maize starch, edible starch|staple
maize|169697|maize, corn, corn meal, corn grits, maize flour, edible maize|staple
besan|174288|besan, gram flour, chickpea flour, bengal gram flour|staple
rice|169756|rice, rice grits, raw rice|staple
oats|173904|oats, rolled oats, oat flour|staple
millet|169702|millet, bajra, pearl millet|staple
jowar|169716|jowar, sorghum|staple
barley|170284|barley|staple
malt|169740|malted barley, barley malt, malt extract, malt|
bran|169722|wheat bran, bran|
gluten|168147|wheat gluten, gluten|
tapioca|169717|tapioca, sago, sabudana, tapioca starch|staple
toor|172436|toor dal, tur dal, arhar dal, pigeon peas|staple
masoor|174284|masoor dal, red lentils, lentils|staple
moong|174256|moong dal, green gram, mung, moong|staple
urad|174259|urad dal, black gram|staple
chana|173756|chana dal, chickpeas, bengal gram, chana, kabuli chana|staple
rajma|173744|rajma, kidney beans|staple
sugar|169655|sugar, sucrose, cane sugar, dextrose, glucose, icing sugar|staple
brown_sugar|168833|brown sugar, jaggery, gur|staple
fructose|169896|fructose|
syrup|168837|invert syrup, invert sugar syrup, invert sugar, liquid glucose, glucose syrup, corn syrup|
honey|169640|honey|staple
maltodextrin|169698|maltodextrin|
palm|171015|palm oil, palmolein, palm olein, refined palm oil, palmolein oil, edible vegetable oil palm, vegetable fat, edible vegetable fat|
sunflower|171025|sunflower oil|staple
soybean_oil|171411|soybean oil, soyabean oil|staple
groundnut_oil|171410|groundnut oil, peanut oil|staple
mustard_oil|172337|mustard oil|staple
coconut_oil|171412|coconut oil|staple
cottonseed_oil|171024|cottonseed oil, cotton seed oil|staple
vegetable_oil|171411|edible vegetable oil, vegetable oil, edible oil, edible vegetable oils, refined oil|
butter|173430|butter|staple
ghee|173412|ghee, milk fat, butter oil, anhydrous milk fat|staple
milk_powder|173454|milk solids, milk powder, whole milk powder, full cream milk powder|staple
skim_powder|170877|skimmed milk powder, skim milk powder, milk solids not fat, skimmed milk solids|staple
whey|171283|whey powder, whey, whey solids|
cheese|173414|cheese, cheese powder|
cream|170859|cream|
milk|171265|milk, toned milk|staple
cocoa|169593|cocoa solids, cocoa powder, cocoa, cocoa mass|staple
cocoa_butter|171421|cocoa butter|
peanut|172430|peanut, peanuts, groundnut, groundnuts|staple
almond|170567|almond, almonds, badam|staple
cashew|170162|cashew, cashews, cashewnut, cashew nut, cashew nuts, kaju|staple
sesame|170150|sesame, til, sesame seeds|staple
coconut|170170|desiccated coconut, dried coconut, coconut|staple
raisin|168165|raisins, raisin|staple
potato|170026|potato, potatoes|
potato_flakes|170445|potato flakes, dehydrated potato, potato powder|
onion_powder|171327|onion powder, dehydrated onion, onion|
garlic_powder|171325|garlic powder, dehydrated garlic, garlic|
chilli|170932|chilli powder, red chilli, chilli, chili, red chilli powder|staple
turmeric|172231|turmeric, turmeric powder|staple
coriander|170922|coriander, coriander powder|staple
cumin|170923|cumin, jeera|staple
pepper|170931|black pepper, pepper|staple
tomato|170459|tomato paste|
soy_flour|174275|soy flour, soya flour, defatted soya flour|
soy_protein|174276|soy protein isolate, soya protein isolate, isolated soy protein|
egg|172188|egg powder|
`;

const ID = { energy: 1008, protein: 1003, carbohydrate: 1005, total_sugars: 2000, total_fat: 1004, saturated_fat: 1258, sodium: 1093, fibre: 1079 };
const values = (f) => {
  const n = new Map(f.foodNutrients.map((x) => [x.nutrient.id, x.amount]));
  return Object.values(ID).map((id) => n.get(id) ?? null);
};
/** USDA's own small / medium / large weights where it has them; else half and one and a half of its usual amount. */
function portions(f) {
  const p = f.foodPortions.map((x) => [String(x.portionDescription ?? "").toLowerCase(), x.gramWeight]);
  const get = (re) => p.find(([d]) => re.test(d))?.[1];
  const usual = get(/not specified/) ?? get(/medium|1 cup/) ?? 100;
  const medium = get(/^1 (medium|regular)/) ?? usual;
  const small = get(/^1 small/);
  const large = get(/^1 (large|regular\/large)/);
  return [small && small < medium ? small : Math.round(medium / 2), medium, large && large > medium ? large : Math.round(medium * 1.5)];
}
const lines = (s) => s.trim().split("\n").map((l) => l.split("|").map((x) => x.trim()));
const must = (map, id, what) => map.get(Number(id)) ?? (() => { throw new Error(`${what}: ${id} is not in the file`); })();

const foods = lines(FOODS).map(([id, fdc, name, words]) => {
  const f = must(survey, fdc, id);
  return `  { id: "${id}", fdcId: ${fdc}, usda: ${JSON.stringify(f.description)}, name: ${JSON.stringify(name)}, words: ${JSON.stringify(words)}, per100: ${JSON.stringify(values(f))}, portions: ${JSON.stringify(portions(f))} },`;
});
const ingredients = lines(INGREDIENTS).map(([id, fdc, words, staple]) => {
  const f = must(legacy, fdc, id);
  return `  { id: "${id}", fdcId: ${fdc}, usda: ${JSON.stringify(f.description)}, words: ${JSON.stringify(words.split(",").map((w) => w.trim()))}, per100: ${JSON.stringify(values(f))}, staple: ${staple === "staple"} },`;
});
writeFileSync(
  new URL("../src/data/refs/commonFoods.ts", import.meta.url),
  `// GENERATED by scripts/fdc-foods.mjs from USDA FoodData Central. Do not edit the numbers by hand.
import type { RefMeta } from "./meta";

export const COMMON_FOODS_META: RefMeta = {
  id: "usda-common-foods",
  title: "Typical nutrition of common foods and packet ingredients (USDA FoodData Central)",
  sourceUrl: "https://fdc.nal.usda.gov/",
  version: "FNDDS 2021-2023 (published 2024-10-31) and SR Legacy (2018-04)",
  retrievedAt: "2026-12-27",
  status: "transcribed",
  notes: "Public domain (CC0). US analyses and recipes: typical values, not any shop's or packet's own. Names, search words and aliases are RAHASYA's. Where USDA gives no small or large size, half and one and a half of its usual amount are used.",
};

/** Order of every \`per100\` list: kcal, then grams; sodium in mg. null = USDA gives no value. */
export const PER100_ORDER = ${JSON.stringify(Object.keys(ID))} as const;

export interface CommonFood {
  id: string;
  fdcId: number;
  usda: string;
  name: string;
  words: string;
  per100: readonly (number | null)[];
  /** Small, medium, large in grams. */
  portions: readonly [number, number, number];
}
export const COMMON_FOODS: readonly CommonFood[] = [
${foods.join("\n")}
];

export interface IngredientFood {
  id: string;
  fdcId: number;
  usda: string;
  words: readonly string[];
  per100: readonly (number | null)[];
  /** Also sold on its own, so it can stand for a single-ingredient pack. */
  staple: boolean;
}
export const INGREDIENT_FOODS: readonly IngredientFood[] = [
${ingredients.join("\n")}
];
`,
);
console.log(`${foods.length} foods, ${ingredients.length} ingredients written.`);
