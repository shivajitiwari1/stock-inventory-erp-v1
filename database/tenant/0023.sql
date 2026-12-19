CREATE TABLE IF NOT EXISTS tenant_marker (tenant varchar(64) primary key, namespace char(16) unique, schemaVersion int);
CREATE TABLE IF NOT EXISTS bins (id varchar(64) primary key, companyId varchar(64), code varchar(40), name varchar(150), status varchar(16), unique(companyId,code));
CREATE TABLE IF NOT EXISTS cost_centres LIKE bins;
CREATE TABLE IF NOT EXISTS financial_years LIKE bins;

