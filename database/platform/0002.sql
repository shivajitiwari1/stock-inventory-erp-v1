-- 0001 bootstrap used the MariaDB local default for the new demo contracts.
UPDATE subscriptions SET startedAt=DATE_SUB(startedAt,INTERVAL 330 MINUTE)
WHERE status='DEMO' AND plan='DEVELOPMENT' AND startedAt=createdAt AND startedAt>UTC_TIMESTAMP();

