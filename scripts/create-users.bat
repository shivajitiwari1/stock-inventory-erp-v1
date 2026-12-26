@echo off
setlocal
node "%~dp0setup-db-users.mjs" %*
exit /b %ERRORLEVEL%
