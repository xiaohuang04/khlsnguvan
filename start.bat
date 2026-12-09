@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Dang khoi dong Kho Hoc Lieu So Mon Ngu Van - TP. Da Nang...
start "" http://127.0.0.1:8010
python server.py 8010
pause
