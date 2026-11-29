# Генерация ассетов через Pollinations (Flux). Лимит: 1 картинка / 45 сек.
# Запуск: powershell -ExecutionPolicy Bypass -File tools/gen-assets.ps1
New-Item -ItemType Directory -Force assets\raw | Out-Null

$chars = @(
  'cute chibi white cat mascot, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border',
  'cute chibi pale blue cat mascot, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border',
  'cute chibi yellow rabbit mascot with long ears, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border',
  'cute chibi pink hamster mascot with round cheeks, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border',
  'cute chibi light brown bear mascot with round ears, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border',
  'cute chibi orange fox mascot with pointy ears and fluffy tail, soft kawaii plush style, big head, small body, sitting upright, front view, full body, big round black dot eyes with tiny white highlights, tiny mouth, blush, thick soft dark outline, pastel colors, plain solid green background, no shadow, no text, no watermark, no border'
)

for ($i = 0; $i -lt $chars.Count; $i++) {
  if (Test-Path "assets\raw\c$i.png") { continue }
  $p = [uri]::EscapeDataString($chars[$i])
  $url = "https://image.pollinations.ai/prompt/${p}?width=1024&height=1024&seed=$((40 + $i))&nologo=true&model=flux"
  curl.exe -sS -L --max-time 150 -o "assets\raw\c$i.png" $url
  Write-Output "c$i $(Get-Item "assets\raw\c$i.png").Length"
  Start-Sleep -Seconds 50
}

if (-not (Test-Path 'assets\raw\room.png')) {
  $p = [uri]::EscapeDataString('cute cozy living room background in soft kawaii cartoon style, wide pastel mint sofa with six seat cushions in the center, front view at eye level, empty sofa with no characters, pastel walls, window with blue sky and clouds, round rug, potted plant, warm floor lamp, simple flat shapes, no text, no watermark, 16:9 widescreen')
  $url = "https://image.pollinations.ai/prompt/${p}?width=1280&height=720&seed=99&nologo=true&model=flux"
  curl.exe -sS -L --max-time 150 -o 'assets\raw\room.png' $url
  Write-Output "room $((Get-Item 'assets\raw\room.png').Length)"
}
