@echo off
cd /d "E:\Demo Website\Stock Inventory Management\stock-inventory-erp"
if exist .next rmdir /s /q .next
echo Cleaned .next directory
echo.
echo Running TypeScript check...
node_modules\.bin\tsc --noEmit
if %errorlevel% neq 0 (
    echo TypeScript check failed
    exit /b 1
)
echo.
echo Running Next.js build...
node_modules\.bin\next build
if %errorlevel% neq 0 (
    echo Next.js build failed
    exit /b 1
)
echo.
echo All checks passed!