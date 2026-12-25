import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as C from "../js/core.js";
import { foodPic, dishPic, FOOD_KINDS, DISH_KINDS } from "../js/pictures.js";

const table = JSON.parse(readFileSync(new URL("../shelf_life.json", import.meta.url)));
C.initShelf(table);
const is = (o) => { for (const [n, k] of Object.entries(o)) assert.equal(foodPic(n).kind, k, n); };

test("食品の絵：よく買う物は狙いどおりの絵になる", () => is({
  鶏むね肉: "chicken", "若鶏もも 切身": "chicken", 豚こま切れ: "pork", 豚バラ: "pork", 牛切り落とし: "beef", 合いびき肉: "mince", 鶏ひき肉: "mince", ウインナー: "wiener", ロースハム: "ham", ベーコン: "bacon",
  刺身盛合せ: "sashimi", 生秋鮭: "salmon", さば: "fish", ぶり切身: "fish", むきえび: "shrimp", たまご: "egg", "明治おいしい牛乳": "milk", ヨーグルト: "yogurt", スライスチーズ: "cheese", バター: "butter",
  絹豆腐: "tofu", ﾄｳﾌ: "tofu", 納豆: "natto", 油揚げ: "aburaage", 厚揚げ: "aburaage", ほうれん草: "spinach", 小松菜: "spinach", レタス: "lettuce", もやし: "moyashi", キャベツ: "cabbage", 白菜: "hakusai", ブロッコリー: "broccoli",
  ピーマン: "pepper", なす: "eggplant", ミニトマト: "tomato", きゅうり: "cucumber", 長ねぎ: "negi", しめじ: "shimeji", しいたけ: "shiitake", にんじん: "carrot", 大根: "daikon", 玉ねぎ: "onion", 新じゃがいも: "potato", さつまいも: "sweetpotato",
  かぼちゃ: "kabocha", にんにく: "garlic", しょうが: "ginger", りんご: "apple", みかん: "mikan", バナナ: "banana", いちご: "strawberry", ぶどう: "grape", キウイ: "kiwi", レモン: "lemon", アボカド: "avocado", とうもろこし: "corn",
  食パン: "bread", うどん: "udon", 焼きそば: "chuka", スパゲッティ: "pasta", 米: "rice", 弁当: "bento", おにぎり: "onigiri", カレー: "box", 残り物: "box", 冷凍うどん: "frozen", 冷凍餃子: "frozen", 冷凍ほうれん草: "frozen", アイス: "ice",
  マヨネーズ: "mayo", ケチャップ: "ketchup", ドレッシング: "dress", ウスターソース: "sauce", 味噌: "miso", 醤油: "soy", キムチ: "kimchi", オレンジジュース: "juice", 緑茶: "tea", ビール: "beer", 天然水: "water", さば缶: "can", ツナ缶: "can", コーン缶: "can",
  レトルトカレー: "retort", カップ麺: "cup", アルファ米: "hijo", カセットボンベ: "gas", こんにゃく: "konnyaku", ちくわ: "chikuwa", 餃子: "gyoza", 切り餅: "mochi", 焼きのり: "nori", 小麦粉: "flour", プリン: "pudding", ケーキ: "cake", ポテトチップス: "snack", いちごジャム: "jam", 唐揚げ: "sozai",
}));
test("食品の絵：似た言葉に引っぱられない", () => is({
  牛乳: "milk", 豆乳: "bottle", ごま豆腐: "tofu", 卵豆腐: "tofu", バナナジュース: "bottle", トマトジュース: "bottle", トマトケチャップ: "ketchup", オイスターソース: "bottle", ごま油: "bottle", めんつゆ: "bottle", 米酢: "bottle", 焼肉のたれ: "bottle", 玉子焼き: "boxp",
  ねぎとろ: "sashimi", りんごジュース: "bottle", レモン汁: "bottle", 牛丼の具: "boxp", 焼き鮭: "salmon", パン粉: "bag", 塩: "bag", 塩鮭: "salmon", そば: "bag", 焼きそば: "chuka", カレールー: "bag", 鶏ガラスープの素: "bag", もも肉: "chicken", 白桃: "peach", 桃: "peach", 梨: "pear", なし: "boxp", 柿: "persimmon", いか: "ika", いかの塩辛: "ika", チーズケーキ: "cake", 生クリーム: "boxp", アイスコーヒー: "bottle", 水菜: "spinach", 水ようかん: "boxp", 梅干し: "boxp",
}));
test("食品の絵：知らない物はテープに名前を書いた容器", () => {
  const p = foodPic("瑞希のひみつの煮物");
  assert.equal(p.kind, "boxp"); assert.equal(p.taped, true);
  assert.equal(foodPic("カレー").taped, true); // 作り置きの容器もテープに名前
  assert.equal(foodPic("牛乳").taped, false);
  assert.equal(foodPic("").kind, "boxp");
});
test("期限表の39種の食品は、9割以上に専用の絵がある", () => {
  const all = table.entries.flatMap((e) => e.keys), miss = all.filter((k) => foodPic(k).kind === "boxp");
  assert.ok(miss.length / all.length < 0.05, `絵が無い：${miss.join("、")}`);
});
test("料理の絵：料理名を優先し、分からなければAIの種類、無ければ null", () => {
  const f = (t, k) => dishPic(t, k);
  assert.equal(f("鶏むね肉とほうれん草のクリーム煮", "itame"), "stew");
  assert.equal(f("鮭としめじのホイル焼き"), "foil");
  assert.equal(f("豚バラ大根", "nikujaga"), "nikujaga");
  assert.equal(f("カレーうどん"), "udon");
  assert.equal(f("豆腐ハンバーグ"), "hamburg");
  assert.equal(f("豚汁"), "misosoup");
  assert.equal(f("ほうれん草のおひたし"), "ohitashi");
  assert.equal(f("謎の料理", "other"), null);
  assert.equal(f("謎の料理", "でたらめ"), null);
  assert.equal(f("謎の料理"), null);
});
test("絵のファイルがそろっている", () => {
  for (const k of FOOD_KINDS) assert.ok(existsSync(new URL(`../img/f/${k}.webp`, import.meta.url)), `f/${k}`);
  for (const k of DISH_KINDS) assert.ok(existsSync(new URL(`../img/d/${k.id}.webp`, import.meta.url)), `d/${k.id}`);
});
