
# ==============================================================================
# LAUNCHER.PS1
# ОБРАБОТКА ФАЙЛОВ NODE.JS
# Поддержка: .js, .css, .ejs
# ==============================================================================

# ==============================================================================
# --- ПУТИ ---
# ==============================================================================

$ScriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path

$DevDirectory = Join-Path $ScriptDirectory "!DEV"
$InputDirectory = Join-Path $DevDirectory "input"
$OutputDirectory = Join-Path $DevDirectory "output"

$CombinedFile = Join-Path $OutputDirectory "Combined_All_Files.txt"
$CleanerScript = Join-Path $ScriptDirectory "cleaner.js"

$BackupDirectory = Join-Path $ScriptDirectory "backup"

$ProjectName = Split-Path $ScriptDirectory -Leaf
$ZipFile = Join-Path $ScriptDirectory "$ProjectName.zip"

# ==============================================================================
# --- НАСТРОЙКИ ---
# ==============================================================================

$Global:RemoveComments = $true

$SupportedExts = @('.js', '.css', '.ejs')

# ==============================================================================
# --- СПИСОК ДЛЯ BACKUP И INPUT ---
# ==============================================================================
# Редактируйте только этот список.
#
# Пункт 9  - обновить backup из корня проекта.
# Пункт 10 - создать ZIP из backup.
# Пункт 11 - сбросить !DEV и загрузить backup в input.
#
# Папки копируются рекурсивно.
# Файлы копируются отдельно.

$BackupItems = @(

    # ПАПКИ
    "config",
    "database",
    "demo",
    "middleware",
    "public",
    "routes",
    "utils",
    "views",

    # ФАЙЛЫ
    ".env",
    ".env.example",
    "app.js",
    "package.json",
    "server.js"

)

# ==============================================================================
# --- ЦВЕТА ---
# ==============================================================================

$C_CYAN = [ConsoleColor]::Cyan
$C_YELLOW = [ConsoleColor]::Yellow
$C_GREEN = [ConsoleColor]::Green
$C_RED = [ConsoleColor]::Red
$C_WHITE = [ConsoleColor]::White
$C_GRAY = [ConsoleColor]::DarkGray
$C_MAGENTA = [ConsoleColor]::Magenta

function Write-Color {
    param(
        [string]$Text,
        $Color = $C_WHITE
    )

    Write-Host $Text -ForegroundColor $Color
}

# ==============================================================================
# --- ПРОВЕРКА ЗАВИСИМОСТЕЙ ---
# ==============================================================================

function Check-Deps {

    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Color "[ERR] Node.js не установлен!" $C_RED
        return $false
    }

    if (-not (Test-Path -LiteralPath $CleanerScript)) {
        Write-Color "[ERR] Не найден cleaner.js" $C_RED
        return $false
    }

    return $true
}

# ==============================================================================
# --- СОЗДАНИЕ ПАПОК ---
# ==============================================================================

function Setup-Folders {

    if (-not (Test-Path -LiteralPath $InputDirectory)) {
        New-Item -ItemType Directory -Force -Path $InputDirectory | Out-Null
    }

    if (-not (Test-Path -LiteralPath $OutputDirectory)) {
        New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
    }
}

# ==============================================================================
# --- ОЧИСТКА КОММЕНТАРИЕВ ---
# ==============================================================================

function Clean-AllComments {

    Write-Color "=== ОЧИСТКА КОММЕНТАРИЕВ (.js/.css/.ejs) ===" $C_CYAN

    Write-Color "Режим: $(if ($Global:RemoveComments) { 'ВКЛ' } else { 'ВЫКЛ' })" $C_GRAY

    Write-Host ""

    if (-not $Global:RemoveComments) {
        Write-Color "Очистка отключена" $C_YELLOW
        Write-Host ""
        return
    }

    if (-not (Check-Deps)) {
        return
    }

    if (-not (Test-Path -LiteralPath $InputDirectory)) {
        Write-Color "[ERR] Папка input не найдена" $C_RED
        return
    }

    try {

        $Result = & node $CleanerScript dir $InputDirectory 2>&1

        $ExitCode = $LASTEXITCODE

        if ($Result) {
            $Result | ForEach-Object { Write-Host $_ }
        }

        if ($ExitCode -ne 0) {
            Write-Color "[ERR] Cleaner завершился с кодом $ExitCode" $C_RED
            return
        }

        Write-Color "[OK] Очистка завершена" $C_GREEN
    }
    catch {

        Write-Color "[ERR] Ошибка очистки: $($_.Exception.Message)" $C_RED
    }

    Write-Host ""
}

# ==============================================================================
# --- КОНВЕРТАЦИЯ В TXT ---
# ==============================================================================

function Convert-ToTxt {

    Write-Color "=== КОНВЕРТАЦИЯ В .TXT ===" $C_CYAN

    Write-Host ""

    if (-not (Test-Path -LiteralPath $InputDirectory)) {
        Write-Color "[ERR] Папка input не найдена" $C_RED
        return
    }

    $Count = 0

    $Files = @(
        Get-ChildItem -LiteralPath $InputDirectory -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $SupportedExts -contains $_.Extension }
    )

    foreach ($File in $Files) {

        $NewName = "$($File.BaseName).txt"

        try {

            Rename-Item -LiteralPath $File.FullName -NewName $NewName -ErrorAction Stop

            Write-Color "[OK] $($File.Name) -> $NewName" $C_GREEN

            $Count++
        }
        catch {

            Write-Color "[ERR] $($File.Name): $($_.Exception.Message)" $C_RED
        }
    }

    Write-Color "Конвертировано: $Count" $C_WHITE

    Write-Host ""
}

# ==============================================================================
# --- ОБЪЕДИНЕНИЕ TXT ---
# ==============================================================================

function Combine-Files {

    Write-Color "=== ОБЪЕДИНЕНИЕ ФАЙЛОВ ===" $C_CYAN

    Write-Host ""

    if (-not (Test-Path -LiteralPath $InputDirectory)) {
        Write-Color "[ERR] Папка input не найдена" $C_RED
        return
    }

    $TxtFiles = @(
        Get-ChildItem -LiteralPath $InputDirectory -Filter "*.txt" -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -ne $CombinedFile } |
        Sort-Object FullName
    )

    if ($TxtFiles.Count -eq 0) {
        Write-Color "[ERR] Нет TXT-файлов" $C_RED
        return
    }

    Setup-Folders

    $Header = @(
        "ОБЪЕДИНЁННЫЙ ФАЙЛ (Node.js)"
        "Создан: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
        "Источник: $InputDirectory"
        "Файлов: $($TxtFiles.Count)"
        "Комментарии: $(if ($Global:RemoveComments) { 'УДАЛЕНЫ' } else { 'ОСТАВЛЕНЫ' })"
        ""
    )

    $Header | Set-Content -LiteralPath $CombinedFile -Encoding UTF8

    $Processed = 0
    $Errors = 0

    foreach ($File in $TxtFiles) {

        try {

            Add-Content -LiteralPath $CombinedFile -Value ("=" * 80) -Encoding UTF8
            Add-Content -LiteralPath $CombinedFile -Value "ФАЙЛ: $($File.FullName)" -Encoding UTF8
            Add-Content -LiteralPath $CombinedFile -Value ("=" * 80) -Encoding UTF8

            $Content = Get-Content -LiteralPath $File.FullName -Encoding UTF8

            if ($Content) {
                $Content | Add-Content -LiteralPath $CombinedFile -Encoding UTF8
            }

            Add-Content -LiteralPath $CombinedFile -Value "" -Encoding UTF8

            Write-Color "[OK] $($File.Name)" $C_GREEN

            $Processed++
        }
        catch {

            Write-Color "[ERR] $($File.Name): $($_.Exception.Message)" $C_RED

            $Errors++
        }
    }

    $SizeKB = [math]::Round((Get-Item -LiteralPath $CombinedFile).Length / 1KB, 2)

    Write-Host ""

    Write-Color "Обработано: $Processed" $C_GREEN
    Write-Color "Ошибок: $Errors" $(if ($Errors -gt 0) { $C_RED } else { $C_GREEN })
    Write-Color "Файл: $CombinedFile" $C_WHITE
    Write-Color "Размер: $SizeKB KB" $C_WHITE

    Write-Host ""
}

# ==============================================================================
# --- ПЕРЕКЛЮЧЕНИЕ ОЧИСТКИ ---
# ==============================================================================

function Toggle-Comments {

    Write-Color "=== НАСТРОЙКА ===" $C_CYAN

    Write-Host ""

    $Global:RemoveComments = -not $Global:RemoveComments

    $Status = if ($Global:RemoveComments) { "ВКЛ" } else { "ВЫКЛ" }

    $Color = if ($Global:RemoveComments) { $C_GREEN } else { $C_YELLOW }

    Write-Color "Очистка комментариев: $Status" $Color

    Write-Host ""
}

# ==============================================================================
# --- СБРОС !DEV ---
# ==============================================================================

function Clean-All {

    Write-Color "=== ПОЛНЫЙ СБРОС !DEV ===" $C_RED

    Write-Host ""

    if (Test-Path -LiteralPath $DevDirectory) {

        try {

            Remove-Item -LiteralPath $DevDirectory -Recurse -Force -ErrorAction Stop

            Write-Color "[OK] !DEV удалена" $C_GREEN
        }
        catch {

            Write-Color "[ERR] Не удалось удалить !DEV: $($_.Exception.Message)" $C_RED

            throw
        }
    }

    try {

        Setup-Folders

        Write-Color "[OK] Структура !DEV восстановлена" $C_GREEN
    }
    catch {

        Write-Color "[ERR] Не удалось создать !DEV: $($_.Exception.Message)" $C_RED

        throw
    }

    Write-Host ""
}

# ==============================================================================
# --- ОТКРЫТЬ ПАПКУ ---
# ==============================================================================

function Open-Folder {

    if (Test-Path -LiteralPath $DevDirectory) {

        Start-Process "explorer.exe" -ArgumentList "`"$DevDirectory`""

        Write-Color "[OK] Открыта !DEV" $C_GREEN
    }
    else {

        Write-Color "[ERR] !DEV не найдена" $C_RED
    }

    Write-Host ""
}

# ==============================================================================
# --- ПРОВЕРКА ПУТИ BACKUP ---
# ==============================================================================

function Test-ValidBackupItem {

    param(
        [string]$Item
    )

    if ([string]::IsNullOrWhiteSpace($Item)) {
        return $false
    }

    $RelativeItem = $Item -replace '/', '\'

    if ([System.IO.Path]::IsPathRooted($RelativeItem)) {
        return $false
    }

    $Parts = $RelativeItem -split '\\'

    if ($Parts -contains '..') {
        return $false
    }

    if ($Parts -contains '.') {
        return $false
    }

    if ($Parts[0] -eq 'backup') {
        return $false
    }

    return $true
}

# ==============================================================================
# --- 9. ОБНОВЛЕНИЕ BACKUP ---
# ==============================================================================

function Backup-Selected {

    Write-Color "=== ОБНОВЛЕНИЕ РЕЗЕРВНОЙ КОПИИ ===" $C_CYAN

    Write-Host ""

    if ($BackupItems.Count -eq 0) {
        Write-Color "[ERR] Список BackupItems пуст!" $C_RED
        return
    }

    if (-not (Test-Path -LiteralPath $BackupDirectory)) {

        New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
    }

    Write-Color "[INFO] Очистка старого backup..." $C_YELLOW

    try {

        Get-ChildItem -LiteralPath $BackupDirectory -Force |
            Remove-Item -Recurse -Force -ErrorAction Stop
    }
    catch {

        Write-Color "[ERR] Не удалось очистить backup: $($_.Exception.Message)" $C_RED

        return
    }

    $Copied = 0
    $Skipped = 0
    $Errors = 0

    foreach ($Item in $BackupItems) {

        if (-not (Test-ValidBackupItem $Item)) {

            Write-Color "[SKIP] Недопустимый путь: $Item" $C_YELLOW

            $Skipped++

            continue
        }

        $RelativeItem = $Item -replace '/', '\'

        $SourcePath = Join-Path $ScriptDirectory $RelativeItem

        if (-not (Test-Path -LiteralPath $SourcePath)) {

            Write-Color "[SKIP] $Item (не найден)" $C_YELLOW

            $Skipped++

            continue
        }

        try {

            Copy-Item `
                -LiteralPath $SourcePath `
                -Destination $BackupDirectory `
                -Recurse `
                -Force `
                -ErrorAction Stop

            Write-Color "[OK] $Item" $C_GREEN

            $Copied++
        }
        catch {

            Write-Color "[ERR] $Item : $($_.Exception.Message)" $C_RED

            $Errors++
        }
    }

    Write-Host ""

    Write-Color "Скопировано: $Copied" $C_GREEN
    Write-Color "Пропущено: $Skipped" $C_YELLOW
    Write-Color "Ошибок: $Errors" $(if ($Errors -gt 0) { $C_RED } else { $C_GREEN })

    Write-Host ""

    if ($Errors -eq 0) {
        Write-Color "[OK] Резервная копия обновлена" $C_GREEN
    }
    else {
        Write-Color "[WARNING] Backup обновлён с ошибками" $C_RED
    }

    Write-Host ""
}

# ==============================================================================
# --- 10. СОЗДАНИЕ ZIP ---
# ==============================================================================

function Create-ZipBackup {

    Write-Color "=== СОЗДАНИЕ ZIP-АРХИВА ===" $C_CYAN

    Write-Host ""

    if (-not (Test-Path -LiteralPath $BackupDirectory)) {

        Write-Color "[ERR] Папка backup не найдена. Сначала выполните пункт 9." $C_RED

        Write-Host ""

        return
    }

    $BackupContents = @(Get-ChildItem -LiteralPath $BackupDirectory -Force)

    if ($BackupContents.Count -eq 0) {

        Write-Color "[ERR] Папка backup пуста!" $C_RED

        Write-Host ""

        return
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $TempZip = "$ZipFile.tmp.zip"

    try {

        if (Test-Path -LiteralPath $TempZip) {
            Remove-Item -LiteralPath $TempZip -Force
        }

        Write-Color "[INFO] Создание временного архива..." $C_YELLOW

        # ZipFile включает скрытые файлы, в том числе .env.
        [System.IO.Compression.ZipFile]::CreateFromDirectory(
            $BackupDirectory,
            $TempZip,
            [System.IO.Compression.CompressionLevel]::Optimal,
            $false
        )

        if (-not (Test-Path -LiteralPath $TempZip)) {
            throw "Временный ZIP не создан"
        }

        # Проверяем архив до замены существующего.
        $Archive = [System.IO.Compression.ZipFile]::OpenRead($TempZip)

        try {
            if ($Archive.Entries.Count -eq 0) {
                throw "Создан пустой ZIP-архив"
            }
        }
        finally {
            $Archive.Dispose()
        }

        # Новый архив готов. Теперь заменяем старый.
        if (Test-Path -LiteralPath $ZipFile) {
            Remove-Item -LiteralPath $ZipFile -Force -ErrorAction Stop
        }

        Move-Item -LiteralPath $TempZip -Destination $ZipFile -ErrorAction Stop

        $ZipSize = [math]::Round((Get-Item -LiteralPath $ZipFile).Length / 1MB, 2)

        Write-Color "[OK] ZIP-архив создан" $C_GREEN
        Write-Color "Имя: $ProjectName.zip" $C_WHITE
        Write-Color "Размер: $ZipSize MB" $C_WHITE
        Write-Color "Путь: $ZipFile" $C_GREEN
    }
    catch {

        Write-Color "[ERR] Ошибка создания ZIP: $($_.Exception.Message)" $C_RED
    }
    finally {

        if (Test-Path -LiteralPath $TempZip) {
            Remove-Item -LiteralPath $TempZip -Force -ErrorAction SilentlyContinue
        }
    }

    Write-Host ""
}

# ==============================================================================
# --- 11. СБРОС !DEV И КОПИРОВАНИЕ BACKUP В INPUT ---
# ==============================================================================

function Copy-BackupToInput {

    Write-Color "=== ПОЛНОЕ ОБНОВЛЕНИЕ !DEV ИЗ BACKUP ===" $C_CYAN

    Write-Host ""

    # Сначала проверяем backup.
    # При отсутствии или пустом backup !DEV не трогаем.

    if (-not (Test-Path -LiteralPath $BackupDirectory)) {

        Write-Color "[ERR] Папка backup не найдена!" $C_RED

        Write-Host ""

        return
    }

    $BackupContents = @(Get-ChildItem -LiteralPath $BackupDirectory -Force)

    if ($BackupContents.Count -eq 0) {

        Write-Color "[ERR] Папка backup пуста!" $C_RED

        Write-Host ""

        return
    }

    if ($BackupItems.Count -eq 0) {

        Write-Color "[ERR] Список BackupItems пуст!" $C_RED

        Write-Host ""

        return
    }

    # Проверяем, что в backup присутствует хотя бы один элемент из списка.
    $AvailableItems = @()

    foreach ($Item in $BackupItems) {

        if (-not (Test-ValidBackupItem $Item)) {
            continue
        }

        $RelativeItem = $Item -replace '/', '\'

        $SourcePath = Join-Path $BackupDirectory $RelativeItem

        if (Test-Path -LiteralPath $SourcePath) {
            $AvailableItems += $Item
        }
    }

    if ($AvailableItems.Count -eq 0) {

        Write-Color "[ERR] В backup нет элементов из списка BackupItems!" $C_RED

        Write-Host ""

        return
    }

    # Полный сброс !DEV, как в пункте 8.
    Write-Color "[INFO] Выполняется полный сброс !DEV..." $C_YELLOW

    try {

        Clean-All
    }
    catch {

        Write-Color "[ERR] Сброс !DEV не выполнен: $($_.Exception.Message)" $C_RED

        return
    }

    Write-Host ""

    Write-Color "Источник: $BackupDirectory" $C_WHITE
    Write-Color "Назначение: $InputDirectory" $C_WHITE

    Write-Host ""

    $Copied = 0
    $Skipped = 0
    $Errors = 0

    foreach ($Item in $BackupItems) {

        if (-not (Test-ValidBackupItem $Item)) {

            Write-Color "[SKIP] Недопустимый путь: $Item" $C_YELLOW

            $Skipped++

            continue
        }

        $RelativeItem = $Item -replace '/', '\'

        $SourcePath = Join-Path $BackupDirectory $RelativeItem

        if (-not (Test-Path -LiteralPath $SourcePath)) {

            Write-Color "[SKIP] $Item (не найден в backup)" $C_YELLOW

            $Skipped++

            continue
        }

        try {

            Copy-Item `
                -LiteralPath $SourcePath `
                -Destination $InputDirectory `
                -Recurse `
                -Force `
                -ErrorAction Stop

            Write-Color "[OK] $Item" $C_GREEN

            $Copied++
        }
        catch {

            Write-Color "[ERR] $Item : $($_.Exception.Message)" $C_RED

            $Errors++
        }
    }

    Write-Host ""

    Write-Color "========================================" $C_CYAN

    Write-Color "Скопировано: $Copied" $C_GREEN
    Write-Color "Пропущено: $Skipped" $C_YELLOW
    Write-Color "Ошибок: $Errors" $(if ($Errors -gt 0) { $C_RED } else { $C_GREEN })

    Write-Color "========================================" $C_CYAN

    Write-Host ""

    if ($Errors -gt 0) {

        Write-Color "[WARNING] !DEV обновлена не полностью!" $C_RED
    }
    else {

        Write-Color "[OK] !DEV полностью обновлена из BACKUP" $C_GREEN
    }

    Write-Host ""
}

# ==============================================================================
# --- ИНФОРМАЦИЯ О СТРУКТУРЕ ---
# ==============================================================================

function Show-Structure {

    Write-Color "=== СТРУКТУРА ===" $C_CYAN

    Write-Host ""

    Write-Color "Корень: $ScriptDirectory" $C_WHITE

    if (Test-Path -LiteralPath $DevDirectory) {

        $In = @(
            Get-ChildItem -LiteralPath $InputDirectory -File -Recurse -ErrorAction SilentlyContinue
        ).Count

        $Out = @(
            Get-ChildItem -LiteralPath $OutputDirectory -File -Recurse -ErrorAction SilentlyContinue
        ).Count

        Write-Color "!DEV/" $C_YELLOW
        Write-Color "  input/ ($In файлов)" $C_GREEN
        Write-Color "  output/ ($Out файлов)" $C_GREEN
    }

    if (Test-Path -LiteralPath $BackupDirectory) {

        $BackupCount = @(
            Get-ChildItem -LiteralPath $BackupDirectory -Force -Recurse -File -ErrorAction SilentlyContinue
        ).Count

        Write-Color "backup/ ($BackupCount файлов)" $C_GREEN
    }

    Write-Color "Поддержка: $($SupportedExts -join ', ')" $C_CYAN

    $Status = if ($Global:RemoveComments) { "ВКЛ" } else { "ВЫКЛ" }

    $Color = if ($Global:RemoveComments) { $C_GREEN } else { $C_RED }

    Write-Color "Очистка комментариев: $Status" $Color

    Write-Host ""
}

# ==============================================================================
# --- ЗАГОЛОВОК ---
# ==============================================================================

function Show-Header {

    Clear-Host

    Write-Color "==================================================" $C_CYAN
    Write-Color "   ОБРАБОТКА ФАЙЛОВ (Node.js + PowerShell)" $C_CYAN
    Write-Color "==================================================" $C_CYAN

    Write-Color "Проект: $ProjectName" $C_GRAY
    Write-Color "Путь: $ScriptDirectory" $C_GRAY

    Write-Host ""
}

# ==============================================================================
# --- МЕНЮ ---
# ==============================================================================

function Show-Menu {

    Write-Color "Действия:" $C_YELLOW

    Write-Color "1. [ОЧИСТКА] Удалить комментарии (.js/.css/.ejs)" $C_MAGENTA
    Write-Color "2. [КОНВЕРТ] Конвертировать в .txt" $C_CYAN
    Write-Color "3. [ОБЪЕДИН] Объединить .txt в один файл" $C_CYAN
    Write-Color "4. [ВСЁ] Очистка -> Конвертация -> Объединение" $C_GREEN
    Write-Color "5. [НАСТР] Очистка $(if ($Global:RemoveComments) { '[ВКЛ]' } else { '[ВЫКЛ]' })" $C_WHITE
    Write-Color "6. [ПАПКА] Открыть !DEV" $C_MAGENTA
    Write-Color "7. [ИНФО] Показать структуру" $C_WHITE
    Write-Color "8. [СБРОС] Полная очистка !DEV" $C_RED
    Write-Color "9. [BACKUP] Обновить резервную копию" $C_GREEN
    Write-Color "10. [ZIP] Создать / обновить ZIP-архив" $C_GREEN
    Write-Color "11. [INPUT] Сбросить !DEV и загрузить BACKUP" $C_MAGENTA
    Write-Color "0. [ВЫХОД] Завершить" $C_RED

    Write-Host ""
}

# ==============================================================================
# --- ОЖИДАНИЕ ПОЛЬЗОВАТЕЛЯ ---
# ==============================================================================

function Wait-ForUser {

    Write-Host ""

    Write-Color "Нажмите любую клавишу..." $C_GRAY

    try {
        $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
    }
    catch {
        Read-Host "Нажмите Enter для продолжения" | Out-Null
    }
}

# ==============================================================================
# === ЗАПУСК ===
# ==============================================================================

Setup-Folders

do {

    Show-Header

    Show-Menu

    $Choice = Read-Host "Выберите (0-11)"

    Write-Host ""

    switch ($Choice) {

        "1" {
            Clean-AllComments
            Wait-ForUser
        }

        "2" {
            Convert-ToTxt
            Wait-ForUser
        }

        "3" {
            Combine-Files
            Wait-ForUser
        }

        "4" {
            Clean-AllComments
            Convert-ToTxt
            Combine-Files
            Wait-ForUser
        }

        "5" {
            Toggle-Comments
            Wait-ForUser
        }

        "6" {
            Open-Folder
            Wait-ForUser
        }

        "7" {
            Show-Structure
            Wait-ForUser
        }

        "8" {
            Clean-All
            Wait-ForUser
        }

        "9" {
            Backup-Selected
            Wait-ForUser
        }

        "10" {
            Create-ZipBackup
            Wait-ForUser
        }

        "11" {
            Copy-BackupToInput
            Wait-ForUser
        }

        "0" {
            Write-Color "Выход..." $C_YELLOW
            exit
        }

        default {
            Write-Color "Неверный выбор!" $C_RED
            Start-Sleep -Seconds 2
        }
    }

} while ($true)
