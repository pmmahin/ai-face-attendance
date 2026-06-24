$modelsDir = Join-Path $PSScriptRoot "models"
if (-not (Test-Path $modelsDir)) {
    New-Item -ItemType Directory -Force -Path $modelsDir
}

$files = @(
    @{ Name = "tiny_face_detector_model-weights_manifest.json"; Folder = "tiny_face_detector" },
    @{ Name = "tiny_face_detector_model-shard1"; Folder = "tiny_face_detector" },
    @{ Name = "face_landmark_68_model-weights_manifest.json"; Folder = "face_landmark_68" },
    @{ Name = "face_landmark_68_model-shard1"; Folder = "face_landmark_68" },
    @{ Name = "face_recognition_model-weights_manifest.json"; Folder = "face_recognition" },
    @{ Name = "face_recognition_model-shard1"; Folder = "face_recognition" },
    @{ Name = "face_recognition_model-shard2"; Folder = "face_recognition" }
)

$baseUrl = "https://raw.githubusercontent.com/justadudewhohacks/face-api.js-models/master/"

foreach ($file in $files) {
    $name = $file.Name
    $folder = $file.Folder
    $url = "${baseUrl}${folder}/${name}"
    $dest = Join-Path $modelsDir $name
    Write-Host "Downloading $name from $url..."
    try {
        Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
        Write-Host "Saved $name"
    } catch {
        Write-Error "Failed to download ${name} - error: $_"
    }
}
Write-Host "All downloads completed!"
