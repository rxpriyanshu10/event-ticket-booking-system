-- Run once with psql from backend, connected to the local postgres database.
\set ON_ERROR_STOP on
DO $$
BEGIN
  IF current_database() <> 'postgres' OR inet_server_addr() <> '127.0.0.1'
     OR inet_server_port() <> 5432 OR EXISTS (
       SELECT FROM pg_database WHERE datname IN ('event_booking_dev', 'event_booking_test')
     ) THEN
    RAISE EXCEPTION 'Expected a fresh local setup on port 5432';
  END IF;
END $$;

-- Keep generated credentials within this session until exported to the local file.
CREATE TEMP TABLE local_connections (setting text);
DO $$
DECLARE
  env text;
  db text;
  secret text;
BEGIN
  FOREACH env IN ARRAY ARRAY['dev', 'test'] LOOP
    db := 'event_booking_' || env;
    secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
                    NOREPLICATION NOBYPASSRLS PASSWORD %L', db || '_user', secret);
    INSERT INTO local_connections VALUES (
      CASE WHEN env = 'test' THEN 'TEST_DATABASE_URL' ELSE 'DATABASE_URL' END
      || '=postgresql://' || db || '_user:' || secret || '@127.0.0.1:5432/' || db
    );
  END LOOP;
END $$;
\copy local_connections TO '.env'

CREATE DATABASE event_booking_dev ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE event_booking_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE event_booking_dev TO event_booking_dev_user;
ALTER DATABASE event_booking_dev ALLOW_CONNECTIONS true;

CREATE DATABASE event_booking_test ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE event_booking_test FROM PUBLIC;
GRANT CONNECT ON DATABASE event_booking_test TO event_booking_test_user;
ALTER DATABASE event_booking_test ALLOW_CONNECTIONS true;

\connect event_booking_dev
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO event_booking_dev_user;
\connect event_booking_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO event_booking_test_user;
