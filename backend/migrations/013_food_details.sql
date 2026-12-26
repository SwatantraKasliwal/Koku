-- Saturated fat per 100 g of the foods in public.foods, which belongs to Thali and is never
-- altered. A food without a row here is one whose source hasn't said, or was stored before this.
CREATE TABLE notepad.food_details (
  food_id   bigint       PRIMARY KEY REFERENCES public.foods (id) ON DELETE CASCADE,
  saturated numeric(6,2) NOT NULL CHECK (saturated >= 0)
);
