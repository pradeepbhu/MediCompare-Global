\getenv app_password APP_PASSWORD
CREATE ROLE mc_app NOSUPERUSER NOBYPASSRLS LOGIN PASSWORD :'app_password';
ALTER DATABASE medicompare_demo OWNER TO mc_app;
