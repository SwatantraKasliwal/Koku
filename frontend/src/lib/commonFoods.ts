import type { Macros } from './types.ts';

/**
 * Everyday foods, matched on the device: instant, and it works offline. Anything not
 * here goes to the server's USDA / Open Food Facts search.
 *
 * Values are per 100 g as eaten. Single ingredients follow USDA FoodData Central;
 * cooked Indian dishes vary by kitchen, so theirs are typical home-style figures.
 *
 *   [name, other names, kcal, protein, carbs, fat, grams of one piece, grams of one cup]
 */
type Entry = [string, string, number, number, number, number, number?, number?];

const T: Entry[] = [
  // Eggs, meat, fish
  ['Boiled egg', 'egg|hard boiled egg|anda|boiled anda', 155, 12.6, 1.1, 10.6, 50],
  ['Egg white', 'boiled egg white|white of egg', 52, 10.9, 0.7, 0.2, 33],
  ['Fried egg', 'half fry|sunny side up', 196, 13.6, 0.8, 14.8, 46],
  ['Omelette', 'omelet|egg omelette|masala omelette|scrambled egg|egg bhurji|anda bhurji', 154, 10.6, 0.6, 11.7, 60],
  ['Chicken breast, cooked', 'chicken|chicken breast|grilled chicken|boiled chicken|grilled chicken breast|boneless chicken|roast chicken', 165, 31, 0, 3.6, 120, 140],
  ['Chicken curry', 'chicken gravy|chicken masala|murgh curry', 124, 11.7, 4, 6.8, 200, 235],
  ['Butter chicken', 'murgh makhani', 145, 10.8, 5, 9.2, 200, 235],
  ['Tandoori chicken', 'chicken tikka|tikka chicken', 150, 23, 3, 5, 80],
  ['Chicken biryani', 'biryani', 160, 8.5, 19, 5.5, 300, 200],
  ['Mutton curry', 'mutton|lamb curry|mutton gravy|rogan josh', 155, 13, 4, 9.8, 200, 235],
  ['Fish, cooked', 'fish|grilled fish|machli', 128, 26, 0, 2.7, 100],
  ['Fish curry', 'machli curry', 110, 12, 4, 5, 200, 235],
  ['Salmon, cooked', 'salmon|grilled salmon', 206, 22, 0, 12.4, 120],
  ['Tuna, canned in water', 'tuna|canned tuna', 116, 25.5, 0, 0.8, 100, 154],
  ['Prawns, cooked', 'prawn|shrimp|jhinga', 99, 24, 0.2, 0.3, 12, 145],
  // Dairy and protein
  ['Paneer', 'raw paneer|cottage cheese indian', 296, 19, 4, 23, 25, 150],
  ['Paneer butter masala', 'paneer makhani|shahi paneer|paneer masala|paneer curry', 190, 7.5, 7, 15, 200, 235],
  ['Palak paneer', 'spinach paneer|saag paneer', 130, 6.5, 5, 9.8, 200, 235],
  ['Tofu', 'soya paneer', 144, 17, 3, 8.7, 25, 150],
  ['Soya chunks, dry', 'soya chunk|soy chunk|soya bean chunk|nutrela|meal maker', 345, 52, 33, 0.5, 1, 60],
  ['Whole milk', 'milk|cow milk|full cream milk|doodh', 61, 3.2, 4.8, 3.3, 244, 244],
  ['Toned milk', 'low fat milk|skimmed milk|double toned milk', 47, 3.4, 4.9, 1.5, 244, 244],
  ['Curd', 'dahi|yogurt|yoghurt|plain yogurt', 61, 3.5, 4.7, 3.3, 100, 245],
  ['Greek yogurt', 'greek yoghurt|hung curd', 73, 9.9, 3.9, 1.9, 150, 245],
  ['Buttermilk', 'chaas|chaach|mattha', 25, 1.4, 2.2, 1, 200, 240],
  ['Sweet lassi', 'lassi', 75, 2.6, 11.5, 2.2, 250, 245],
  ['Cheese slice', 'cheese|processed cheese|amul cheese', 310, 18, 5, 24.5, 20, 113],
  ['Butter', 'makhan|amul butter', 717, 0.9, 0.1, 81, 5],
  ['Ghee', 'desi ghee', 900, 0, 0, 100, 5],
  ['Whey protein', 'whey|protein powder|protein shake|whey isolate', 390, 78, 8, 5.5, 32],
  // Rice, breads, grains
  ['White rice, cooked', 'rice|white rice|steamed rice|boiled rice|plain rice|chawal|basmati rice', 130, 2.7, 28.2, 0.3, 158, 158],
  ['Brown rice, cooked', 'brown rice', 123, 2.7, 25.6, 1, 195, 195],
  ['Jeera rice', 'cumin rice', 155, 2.9, 28, 3.4, 158, 158],
  ['Fried rice', 'veg fried rice|egg fried rice', 165, 4, 27, 4.5, 250, 165],
  ['Vegetable pulao', 'pulao|pulav|veg pulao|veg biryani', 140, 3, 23, 4, 250, 165],
  ['Lemon rice', 'chitranna', 160, 3, 27, 4.5, 250, 165],
  ['Curd rice', 'thayir sadam|dahi rice', 105, 3, 16, 3, 250, 200],
  ['Khichdi', 'dal khichdi|moong dal khichdi', 105, 4, 17, 2.4, 250, 220],
  ['Roti', 'chapati|chapatti|phulka|wheat roti', 297, 9.8, 55, 4.5, 35],
  ['Butter roti', 'tandoori roti|butter chapati|ghee roti', 320, 9, 52, 8.5, 45],
  ['Plain paratha', 'paratha|parantha', 326, 7, 45, 13.2, 70],
  ['Aloo paratha', 'potato paratha|aloo parantha', 245, 5.5, 35, 9.5, 120],
  ['Naan', 'plain naan', 290, 9.5, 50, 5.5, 90],
  ['Butter naan', 'garlic naan', 320, 9, 49, 10, 95],
  ['Poori', 'puri', 345, 7, 44, 16, 25],
  ['Bhatura', 'bhature', 330, 8, 46, 13, 80],
  ['White bread', 'bread|bread slice|toast|white toast', 265, 9, 49, 3.2, 28],
  ['Brown bread', 'whole wheat bread|wheat bread|multigrain bread|brown toast', 250, 12, 43, 3.5, 30],
  ['Pav', 'bun|pao|ladi pav', 290, 9, 52, 5, 40],
  ['Oats, dry', 'oat|rolled oat|oatmeal|masala oat', 379, 13.2, 67.7, 6.5, 40, 81],
  ['Muesli', 'granola', 400, 10, 68, 9, 45, 85],
  ['Corn flakes', 'cornflake|cereal', 370, 7, 84, 0.6, 30, 28],
  ['Pasta, cooked', 'pasta|macaroni|spaghetti', 158, 5.8, 31, 0.9, 200, 140],
  ['Instant noodles, cooked', 'maggi|noodle|instant noodle|ramen', 135, 3, 19, 5.2, 240, 200],
  ['Quinoa, cooked', 'quinoa', 120, 4.4, 21.3, 1.9, 185, 185],
  // Breakfast and snacks
  ['Idli', 'idly|rava idli', 130, 4.2, 26, 0.6, 40],
  ['Plain dosa', 'dosa|sada dosa', 190, 4.2, 31, 5.2, 90],
  ['Masala dosa', 'mysore masala dosa', 180, 4, 28, 5.8, 180],
  ['Uttapam', 'onion uttapam', 170, 4.5, 28, 4.5, 130],
  ['Medu vada', 'vada|sambar vada|wada', 280, 9.5, 29, 14, 50],
  ['Vada pav', 'wada pav|vadapav', 270, 6.5, 37, 11, 150],
  ['Upma', 'rava upma|suji upma', 125, 3, 19, 4.2, 200, 200],
  ['Poha', 'kanda poha|aval|flattened rice', 140, 2.9, 24, 3.8, 200, 160],
  ['Pav bhaji', 'bhaji pav', 165, 4.2, 22, 6.8, 350],
  ['Samosa', 'aloo samosa', 290, 5, 32, 16, 90],
  ['Pakora', 'pakoda|bhajiya|onion pakora', 290, 7.5, 27, 17, 20],
  ['Dhokla', 'khaman|khaman dhokla', 160, 6.5, 24, 4.2, 40],
  ['Chole bhature', 'chola bhatura|chole bhatura', 240, 7, 30, 10.5, 350],
  ['Veg sandwich', 'sandwich|vegetable sandwich|grilled sandwich', 220, 7, 30, 8, 150],
  ['Veg burger', 'burger|aloo tikki burger', 240, 6.5, 32, 10, 150],
  ['Chicken burger', '', 250, 13, 25, 11, 180],
  ['Pizza', 'pizza slice|cheese pizza|margherita pizza', 266, 11.4, 33.3, 9.7, 107],
  ['French fries', 'fries|finger chip', 312, 3.4, 41, 15, 117],
  ['Potato chips', 'chip|lay|wafer', 536, 7, 53, 35, 30],
  ['Momos', 'momo|veg momo|dumpling', 180, 6, 27, 5, 25],
  ['Popcorn', '', 387, 12.9, 78, 4.5, 20, 8],
  ['Marie biscuit', 'biscuit|marie|glucose biscuit|parle g', 450, 7, 76, 13, 6],
  ['Digestive biscuit', 'digestive', 480, 7, 65, 21, 15],
  // Dal, beans, vegetables
  ['Dal, cooked', 'dal|daal|dhal|toor dal|yellow dal|dal tadka|dal fry|moong dal|masoor dal|lentil', 105, 6, 14.5, 2.6, 200, 200],
  ['Dal makhani', 'dal makhni|black dal', 140, 6, 14, 6.8, 200, 200],
  ['Rajma', 'rajma masala|rajma curry|kidney bean', 115, 6, 16, 3, 200, 200],
  ['Chole', 'chana masala|chickpea curry|chhole|chana|channa masala', 140, 6.5, 19, 4.2, 200, 200],
  ['Chickpeas, boiled', 'chickpea|boiled chana|boiled chickpea|kabuli chana', 164, 8.9, 27.4, 2.6, 100, 164],
  ['Black chana, boiled', 'kala chana|black chana', 150, 8.5, 26, 2, 100, 164],
  ['Roasted chana', 'bhuna chana|roasted gram', 370, 20, 58, 6, 30],
  ['Moong sprouts', 'sprout|moong sprout|sprout salad', 30, 3, 5.9, 0.2, 100, 104],
  ['Sambar', 'sambhar', 60, 2.8, 9, 1.5, 200, 240],
  ['Rasam', '', 25, 1, 4, 0.6, 200, 240],
  ['Aloo sabzi', 'aloo|aloo curry|potato curry|potato sabzi|jeera aloo', 110, 2, 16, 4.5, 150, 200],
  ['Aloo gobi', 'gobi sabzi|cauliflower sabzi', 95, 2.5, 11, 4.8, 150, 200],
  ['Bhindi sabzi', 'bhindi|bhindi masala|okra', 95, 2.2, 9, 5.8, 150, 180],
  ['Mixed vegetable sabzi', 'sabzi|sabji|mixed veg|mix veg|vegetable curry|veg curry', 90, 2.5, 10, 4.5, 150, 200],
  ['Baingan bharta', 'baingan|brinjal', 85, 1.8, 9, 5, 150, 200],
  ['Boiled potato', 'potato|boiled aloo', 87, 1.9, 20.1, 0.1, 150, 156],
  ['Sweet potato, boiled', 'sweet potato|shakarkandi', 76, 1.4, 17.7, 0.1, 130, 200],
  ['Cucumber', 'kheera|kakdi', 15, 0.7, 3.6, 0.1, 200, 104],
  ['Tomato', 'tamatar', 18, 0.9, 3.9, 0.2, 120, 180],
  ['Onion', 'pyaz', 40, 1.1, 9.3, 0.1, 110, 160],
  ['Carrot', 'gajar', 41, 0.9, 9.6, 0.2, 60, 128],
  ['Broccoli', 'steamed broccoli|boiled broccoli', 35, 2.4, 7.2, 0.4, 100, 91],
  ['Spinach', 'palak', 23, 2.9, 3.6, 0.4, 100, 30],
  ['Green salad', 'salad|kachumber|veg salad', 25, 1.2, 5, 0.2, 100, 100],
  ['Raita', 'boondi raita|cucumber raita', 65, 2.8, 5.5, 3.4, 100, 240],
  ['Sweet corn, boiled', 'corn|sweet corn|bhutta', 96, 3.4, 21, 1.5, 100, 164],
  // Fruit
  ['Banana', 'kela', 89, 1.1, 22.8, 0.3, 118, 150],
  ['Apple', 'seb', 52, 0.3, 13.8, 0.2, 182, 109],
  ['Orange', 'santra', 47, 0.9, 11.8, 0.1, 131, 180],
  ['Mango', 'aam', 60, 0.8, 15, 0.4, 200, 165],
  ['Papaya', 'papita', 43, 0.5, 10.8, 0.3, 150, 145],
  ['Watermelon', 'tarbooz', 30, 0.6, 7.6, 0.2, 280, 152],
  ['Grapes', 'grape|angoor', 69, 0.7, 18.1, 0.2, 5, 151],
  ['Pomegranate', 'anar', 83, 1.7, 18.7, 1.2, 170, 174],
  ['Guava', 'amrood|peru', 68, 2.6, 14.3, 1, 100, 165],
  ['Pineapple', 'ananas', 50, 0.5, 13.1, 0.1, 84, 165],
  ['Strawberries', 'strawberry', 32, 0.7, 7.7, 0.3, 12, 152],
  ['Kiwi', '', 61, 1.1, 14.7, 0.5, 69, 180],
  ['Dates', 'date|khajur', 282, 2.5, 75, 0.4, 8],
  // Nuts and spreads
  ['Almonds', 'almond|badam', 579, 21.2, 21.6, 49.9, 1.2, 143],
  ['Cashews', 'cashew|kaju', 553, 18.2, 30.2, 43.9, 1.5, 137],
  ['Walnuts', 'walnut|akhrot', 654, 15.2, 13.7, 65.2, 4, 117],
  ['Peanuts', 'peanut|moongfali|groundnut', 567, 25.8, 16.1, 49.2, 1, 146],
  ['Raisins', 'raisin|kishmish', 299, 3.1, 79.2, 0.5, 0.5, 145],
  ['Peanut butter', '', 588, 25, 20, 50, 16],
  ['Honey', 'shahad', 304, 0.3, 82.4, 0, 21],
  ['Sugar', 'cheeni|shakkar', 387, 0, 100, 0, 4, 200],
  ['Jaggery', 'gud|gur', 383, 0.4, 98, 0.1, 10],
  ['Cooking oil', 'oil|olive oil|sunflower oil|mustard oil', 884, 0, 0, 100, 5],
  // Drinks and sweets
  ['Tea with milk', 'tea|chai|milk tea|masala chai', 40, 1, 5.5, 1.5, 150, 200],
  ['Coffee with milk', 'coffee|filter coffee|milk coffee|latte|cappuccino', 45, 1.8, 5, 1.9, 150, 200],
  ['Black coffee', 'americano|espresso', 2, 0.2, 0, 0, 240, 240],
  ['Green tea', 'black tea', 1, 0, 0.2, 0, 240, 240],
  ['Coconut water', 'nariyal pani', 19, 0.7, 3.7, 0.2, 240, 240],
  ['Orange juice', 'juice|fruit juice|fresh juice', 45, 0.7, 10.4, 0.2, 240, 248],
  ['Cola', 'coke|coca cola|pepsi|soft drink|cold drink', 42, 0, 10.6, 0, 330, 240],
  ['Beer', '', 43, 0.5, 3.6, 0, 330, 240],
  ['Gulab jamun', '', 320, 5.5, 47, 12.5, 50],
  ['Rasgulla', 'rosogulla', 186, 4, 40, 1.5, 50],
  ['Jalebi', '', 380, 4, 62, 13.5, 40],
  ['Laddu', 'ladoo|besan laddu|motichoor laddu', 435, 8, 54, 21, 40],
  ['Kheer', 'rice kheer|payasam', 140, 3.5, 21, 4.5, 150, 240],
  ['Ice cream', 'vanilla ice cream', 207, 3.5, 23.6, 11, 66, 132],
  ['Dark chocolate', '', 580, 7, 46, 41, 10],
  ['Milk chocolate', 'chocolate|dairy milk', 535, 7.7, 59.4, 29.7, 10],
];

/**
 * Fibre and saturated fat per 100 g of the dishes above, "name fibre saturated". From the
 * same kind of source: USDA for single ingredients, typical home cooking for the rest.
 */
const FIBRE_AND_SATURATED = new Map((
  'Boiled egg 0 3.3|Egg white 0 0|Fried egg 0 4.3|Omelette 0 3.3|Chicken breast, cooked 0 1|Chicken curry 0.8 1.6|Butter chicken 0.8 4.2|Tandoori chicken 0.4 1.4' +
  '|Chicken biryani 0.8 1.5|Mutton curry 0.8 3.8|Fish, cooked 0 0.6|Fish curry 0.6 0.9|Salmon, cooked 0 2.4|Tuna, canned in water 0 0.2|Prawns, cooked 0 0.1|Paneer 0 14.5' +
  '|Paneer butter masala 1 8.2|Palak paneer 1.6 5|Tofu 2.3 1.3|Soya chunks, dry 13 0.1|Whole milk 0 1.9|Toned milk 0 0.9|Curd 0 2.1|Greek yogurt 0 1.2' +
  '|Buttermilk 0 0.6|Sweet lassi 0 1.4|Cheese slice 0 15|Butter 0 51|Ghee 0 62|Whey protein 0.5 2.5|White rice, cooked 0.4 0.1|Brown rice, cooked 1.6 0.2' +
  '|Jeera rice 0.6 1|Fried rice 1.1 0.7|Vegetable pulao 1.3 0.9|Lemon rice 0.9 0.6|Curd rice 0.5 1.6|Khichdi 1.8 1.1|Roti 7.8 0.8|Butter roti 7 3.6' +
  '|Plain paratha 6.5 4.2|Aloo paratha 4.3 3|Naan 2.2 1.2|Butter naan 2.2 4.4|Poori 5.5 2.3|Bhatura 2 2|White bread 2.7 0.7|Brown bread 6 0.7' +
  '|Pav 2.4 1.1|Oats, dry 10.1 1.1|Muesli 7.5 1.5|Corn flakes 3.3 0.1|Pasta, cooked 1.8 0.2|Instant noodles, cooked 1 2.5|Quinoa, cooked 2.8 0.2|Idli 1.3 0.1' +
  '|Plain dosa 1.3 0.8|Masala dosa 1.8 1|Uttapam 1.6 0.7|Medu vada 5 1.9|Vada pav 3 1.8|Upma 1.4 0.7|Poha 1.2 0.6|Pav bhaji 3 3' +
  '|Samosa 2.8 4|Pakora 4 2.2|Dhokla 2.6 0.6|Chole bhature 4 1.6|Veg sandwich 2.6 2.4|Veg burger 2.8 2.6|Chicken burger 1.5 3|Pizza 2.3 4.5' +
  '|French fries 3.8 2.3|Potato chips 4.4 9.5|Momos 1.6 0.9|Popcorn 14.5 0.6|Marie biscuit 2 6.2|Digestive biscuit 3.6 10|Dal, cooked 3.8 0.9|Dal makhani 3.8 3.8' +
  '|Rajma 4.6 0.4|Chole 5 0.5|Chickpeas, boiled 7.6 0.3|Black chana, boiled 7.8 0.2|Roasted chana 17 0.7|Moong sprouts 1.8 0|Sambar 1.9 0.2|Rasam 0.6 0.1' +
  '|Aloo sabzi 1.9 0.6|Aloo gobi 2.2 0.6|Bhindi sabzi 3 0.7|Mixed vegetable sabzi 2.9 0.6|Baingan bharta 2.8 0.7|Boiled potato 1.8 0|Sweet potato, boiled 2.5 0|Cucumber 0.5 0' +
  '|Tomato 1.2 0|Onion 1.7 0|Carrot 2.8 0|Broccoli 3.3 0.1|Spinach 2.2 0.1|Green salad 1.5 0|Raita 0.4 2|Sweet corn, boiled 2.4 0.2' +
  '|Banana 2.6 0.1|Apple 2.4 0|Orange 2.4 0|Mango 1.6 0.1|Papaya 1.7 0.1|Watermelon 0.4 0|Grapes 0.9 0.1|Pomegranate 4 0.1' +
  '|Guava 5.4 0.3|Pineapple 1.4 0|Strawberries 2 0|Kiwi 3 0|Dates 8 0|Almonds 12.5 3.8|Cashews 3.3 7.8|Walnuts 6.7 6.1' +
  '|Peanuts 8.5 6.3|Raisins 3.7 0.1|Peanut butter 6 10.3|Honey 0.2 0|Sugar 0 0|Jaggery 0 0|Cooking oil 0 13|Tea with milk 0 0.9' +
  '|Coffee with milk 0 1.1|Black coffee 0 0|Green tea 0 0|Coconut water 1.1 0.2|Orange juice 0.2 0|Cola 0 0|Beer 0 0|Gulab jamun 0.6 6.5' +
  '|Rasgulla 0 0.9|Jalebi 0.6 4|Laddu 3.4 9.5|Kheer 0.2 2.7|Ice cream 0.7 6.8|Dark chocolate 9 24|Milk chocolate 3.4 18.5'
).split('|').map(row => {
  const [, name, fibre, sat] = row.match(/^(.+) ([\d.]+) ([\d.]+)$/)!;
  return [name, { fibre: Number(fibre), sat: Number(sat) }];
}));

export interface CommonFood {
  name: string;
  aliases: string[];
  per100: Macros;
  piece?: number;
  cup?: number;
}

export const COMMON_FOODS: CommonFood[] = T.map(([name, also, cal, protein, carbs, fat, piece, cup]) => ({
  name,
  aliases: [name, ...also.split('|').filter(Boolean)],
  per100: { cal, protein, carbs, fat, ...FIBRE_AND_SATURATED.get(name) },
  piece,
  cup,
}));
