-- Демонстраційний каталог для портфоліо. Перед реальним запуском замініть послуги,
-- ціни, імена майстрів та графік на дані салону.
INSERT INTO services (id, name, duration_min, price, active) VALUES
  (1, 'Жіноча стрижка', 60, 700, 1),
  (2, 'Укладання волосся', 60, 600, 1),
  (3, 'Манікюр із покриттям', 90, 900, 1),
  (4, 'Корекція та фарбування брів', 45, 500, 1)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name, duration_min = excluded.duration_min,
  price = excluded.price, active = excluded.active;

INSERT INTO masters (id, name, active) VALUES
  (1, 'Ірина Коваль', 1),
  (2, 'Олена Савчук', 1),
  (3, 'Марія Бондар', 1)
ON CONFLICT(id) DO UPDATE SET name = excluded.name, active = excluded.active;

INSERT INTO master_services (master_id, service_id) VALUES
  (1, 1), (1, 2), (1, 4),
  (2, 1), (2, 3), (2, 4),
  (3, 2), (3, 3)
ON CONFLICT(master_id, service_id) DO NOTHING;

-- Графік: понеділок–п’ятниця 10:00–19:00, субота 10:00–16:00, неділя — вихідний.
INSERT INTO work_hours (master_id, weekday, start_min, end_min) VALUES
  (1, 1, 600, 1140), (1, 2, 600, 1140), (1, 3, 600, 1140), (1, 4, 600, 1140), (1, 5, 600, 1140), (1, 6, 600, 960),
  (2, 1, 600, 1140), (2, 2, 600, 1140), (2, 3, 600, 1140), (2, 4, 600, 1140), (2, 5, 600, 1140), (2, 6, 600, 960),
  (3, 1, 600, 1140), (3, 2, 600, 1140), (3, 3, 600, 1140), (3, 4, 600, 1140), (3, 5, 600, 1140), (3, 6, 600, 960)
ON CONFLICT(master_id, weekday) DO UPDATE SET
  start_min = excluded.start_min, end_min = excluded.end_min;

DELETE FROM breaks WHERE master_id IN (1, 2, 3);
INSERT INTO breaks (master_id, weekday, start_min, end_min) VALUES
  (1, 1, 840, 870), (1, 2, 840, 870), (1, 3, 840, 870), (1, 4, 840, 870), (1, 5, 840, 870),
  (2, 1, 840, 870), (2, 2, 840, 870), (2, 3, 840, 870), (2, 4, 840, 870), (2, 5, 840, 870),
  (3, 1, 840, 870), (3, 2, 840, 870), (3, 3, 840, 870), (3, 4, 840, 870), (3, 5, 840, 870);
