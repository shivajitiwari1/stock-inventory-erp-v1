CREATE TABLE IF NOT EXISTS principals (
 id varchar(64) primary key, name varchar(255), email varchar(255) unique, password varchar(255) not null,
 permissions longtext, active boolean default true, version int default 1, mfa text, lastStep bigint default 0, recovery text);
CREATE TABLE IF NOT EXISTS sessions (
 digest char(64) primary key, audience varchar(16), actor varchar(64), companyId varchar(64), version int,
 epoch int, expires datetime, touched datetime default current_timestamp, verified datetime, pending text, index(actor), index(companyId), index(expires));
CREATE TABLE IF NOT EXISTS registry (
 companyId varchar(64) primary key, namespace char(16) unique, adminId varchar(64), adminName varchar(255), adminEmail varchar(255),
 provisioning varchar(24) default 'QUEUED', epoch int default 1, schemaVersion int, migrated datetime,
 metrics text, measured datetime, held boolean default false, generation int default 0, requested datetime, purgeAfter datetime, backupId char(16),
 foreign key(companyId) references companies(id));
CREATE TABLE IF NOT EXISTS events (
 id bigint primary key auto_increment, requestId char(36), actor varchar(64), companyId varchar(64), action varchar(64),
 reason varchar(500), details text, outcome varchar(20), created datetime default current_timestamp,index(companyId,created));
CREATE TABLE IF NOT EXISTS versions (
 id char(36) primary key, planKey varchar(30), terms longtext, state varchar(20), created datetime(6) default current_timestamp(6));
CREATE TABLE IF NOT EXISTS policies (
 name varchar(64) primary key, value text);
INSERT IGNORE INTO policies VALUES ('registration','open'),('backupInterval','0'),('timezone','Asia/Kolkata'),('currency','INR');
CREATE TABLE IF NOT EXISTS drafts (
 id char(36) primary key, contentKey varchar(100), contentValue text, state varchar(16), created datetime(6) default current_timestamp(6));
CREATE TABLE IF NOT EXISTS messages (
 id char(36) primary key, ticket varchar(64), actor varchar(64), body text, internal boolean, created datetime(6) default current_timestamp(6),
 foreign key(ticket) references support_tickets(id));
CREATE TABLE IF NOT EXISTS recovery_jobs (
 id char(36) primary key, companyId varchar(64), generation int, kind varchar(24), state varchar(24), artifact char(16),
 digest char(64), created datetime default current_timestamp, completed datetime, index(companyId));
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS assigned varchar(64), ADD COLUMN IF NOT EXISTS category varchar(50);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS versionId char(36), ADD COLUMN IF NOT EXISTS terms longtext, ADD COLUMN IF NOT EXISTS cycle varchar(12) default 'MONTHLY';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS tax decimal(18,2) default 0, ADD COLUMN IF NOT EXISTS verifier varchar(64), ADD UNIQUE INDEX IF NOT EXISTS ref_unique(reference);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS consentAt datetime, ADD COLUMN IF NOT EXISTS companyCode varchar(40), ADD COLUMN IF NOT EXISTS versionId char(36);
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS scheduled datetime;
ALTER TABLE site_plans ADD COLUMN IF NOT EXISTS versionId char(36), ADD COLUMN IF NOT EXISTS projectLimit int default 10, ADD COLUMN IF NOT EXISTS supportTier varchar(40) default 'Standard';
CREATE TABLE IF NOT EXISTS migration_history (id varchar(100) primary key, checksum char(64), applied datetime default current_timestamp);

