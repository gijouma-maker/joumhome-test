@echo off
cd /d "%~dp0"
echo Sammle Trainings-Beispiele (gepruefte Bons) ...
node --no-warnings trainingsdaten.js
pause
