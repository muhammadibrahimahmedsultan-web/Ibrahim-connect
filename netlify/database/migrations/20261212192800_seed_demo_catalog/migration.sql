-- DEMONSTRATION CATALOGUE ONLY.
-- These networks/packages/prices are sample data for testing the platform.
-- Prices are NOT real supplier agreements. Every package is flagged is_demo_price = true.
-- No suppliers are seeded: Ibrahim Connect has no supplier partnerships recorded yet.

INSERT INTO "networks" ("code","name","brand_color","sort_order") VALUES
  ('mtn','MTN','#ffcc00',1),
  ('airtel','Airtel','#e40000',2),
  ('glo','Glo','#3aa935',3),
  ('9mobile','9mobile','#006b3e',4)
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "settings" ("key","value") VALUES
  ('default_commission_rate_bp','300'),
  ('platform_mode','demo')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "packages" ("network_id","category","data_amount","validity","selling_price_kobo","supplier_cost_kobo","income_model","commission_rate_bp","is_demo_price","sort_order")
SELECT n.id, v.category, v.data_amount, v.validity, v.price, v.cost, v.model, v.rate, v.demo, v.sort
FROM "networks" n, (VALUES
  ('daily','100 MB','1 day',10000,9000,'margin',0,true,1),
  ('daily','500 MB','1 day',35000,31500,'margin',0,true,2),
  ('daily','1 GB','1 day',50000,45000,'margin',0,true,3),
  ('weekly','1.5 GB','7 days',100000,90000,'margin',0,true,4),
  ('weekly','3 GB','7 days',150000,136000,'margin',0,true,5),
  ('weekly','6 GB','7 days',250000,228000,'margin',0,true,6),
  ('monthly','5 GB','30 days',250000,228000,'margin',0,true,7),
  ('monthly','10 GB','30 days',450000,410000,'margin',0,true,8),
  ('monthly','20 GB','30 days',750000,690000,'margin',0,true,9)
) AS v(category, data_amount, validity, price, cost, model, rate, demo, sort)
WHERE n.code = 'mtn';
--> statement-breakpoint
INSERT INTO "packages" ("network_id","category","data_amount","validity","selling_price_kobo","supplier_cost_kobo","income_model","commission_rate_bp","is_demo_price","sort_order")
SELECT n.id, v.category, v.data_amount, v.validity, v.price, v.cost, v.model, v.rate, v.demo, v.sort
FROM "networks" n, (VALUES
  ('daily','150 MB','1 day',10000,9000,'margin',0,true,1),
  ('daily','500 MB','1 day',30000,27000,'margin',0,true,2),
  ('daily','1 GB','1 day',45000,40500,'margin',0,true,3),
  ('weekly','1.5 GB','7 days',95000,86000,'margin',0,true,4),
  ('weekly','3.5 GB','7 days',150000,136000,'margin',0,true,5),
  ('weekly','6 GB','7 days',240000,219000,'margin',0,true,6),
  ('monthly','4 GB','30 days',200000,182000,'margin',0,true,7),
  ('monthly','10 GB','30 days',420000,383000,'margin',0,true,8),
  ('monthly','18 GB','30 days',680000,625000,'margin',0,true,9)
) AS v(category, data_amount, validity, price, cost, model, rate, demo, sort)
WHERE n.code = 'airtel';
--> statement-breakpoint
INSERT INTO "packages" ("network_id","category","data_amount","validity","selling_price_kobo","supplier_cost_kobo","income_model","commission_rate_bp","is_demo_price","sort_order")
SELECT n.id, v.category, v.data_amount, v.validity, v.price, v.cost, v.model, v.rate, v.demo, v.sort
FROM "networks" n, (VALUES
  ('daily','200 MB','1 day',10000,10000,'commission',300,true,1),
  ('daily','750 MB','1 day',30000,30000,'commission',300,true,2),
  ('daily','1.5 GB','1 day',50000,50000,'commission',300,true,3),
  ('weekly','2 GB','7 days',90000,90000,'commission',300,true,4),
  ('weekly','4 GB','7 days',150000,150000,'commission',300,true,5),
  ('weekly','7.5 GB','7 days',250000,250000,'commission',300,true,6),
  ('monthly','6 GB','30 days',240000,240000,'commission',300,true,7),
  ('monthly','12 GB','30 days',430000,430000,'commission',300,true,8),
  ('monthly','24 GB','30 days',720000,720000,'commission',300,true,9)
) AS v(category, data_amount, validity, price, cost, model, rate, demo, sort)
WHERE n.code = 'glo';
--> statement-breakpoint
INSERT INTO "packages" ("network_id","category","data_amount","validity","selling_price_kobo","supplier_cost_kobo","income_model","commission_rate_bp","is_demo_price","sort_order")
SELECT n.id, v.category, v.data_amount, v.validity, v.price, v.cost, v.model, v.rate, v.demo, v.sort
FROM "networks" n, (VALUES
  ('daily','100 MB','1 day',10000,9000,'margin',0,true,1),
  ('daily','650 MB','1 day',35000,31500,'margin',0,true,2),
  ('daily','1 GB','1 day',50000,45500,'margin',0,true,3),
  ('weekly','1.5 GB','7 days',100000,90500,'margin',0,true,4),
  ('weekly','3 GB','7 days',160000,146000,'margin',0,true,5),
  ('weekly','5 GB','7 days',230000,210000,'margin',0,true,6),
  ('monthly','4.5 GB','30 days',220000,200000,'margin',0,true,7),
  ('monthly','11 GB','30 days',450000,412000,'margin',0,true,8),
  ('monthly','20 GB','30 days',760000,700000,'margin',0,true,9)
) AS v(category, data_amount, validity, price, cost, model, rate, demo, sort)
WHERE n.code = '9mobile';
