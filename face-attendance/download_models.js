const fs = require('fs');
const path = require('path');
const https = require('https');

const modelsDir = path.join(__dirname, 'models');
if (!fs.existsSync(modelsDir)) {
    fs.mkdirSync(modelsDir);
}

const files = [
    'tiny_face_detector_model-weights_manifest.json',
    'tiny_face_detector_model-shard1',
    'face_landmark_68_model-weights_manifest.json',
    'face_landmark_68_model-shard1',
    'face_recognition_model-weights_manifest.json',
    'face_recognition_model-shard1',
    'face_recognition_model-shard2'
];

const baseUrl = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js-models/master/';

function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(dest);
        https.get(url, (response) => {
            if (response.statusCode !== 200) {
                reject(new Error(`Failed to download ${url}: HTTP Status ${response.statusCode}`));
                return;
            }
            response.pipe(file);
            file.on('finish', () => {
                file.close(resolve);
            });
        }).on('error', (err) => {
            fs.unlink(dest, () => reject(err));
        });
    });
}

async function start() {
    console.log('Downloading face-api.js models...');
    for (const file of files) {
        const dest = path.join(modelsDir, file);
        const folder = file.includes('tiny_face_detector') 
            ? 'tiny_face_detector/' 
            : file.includes('face_landmark') 
                ? 'face_landmark_68/' 
                : 'face_recognition/';
        const url = baseUrl + folder + file;
        console.log(`Downloading ${file} from ${url}...`);
        try {
            await downloadFile(url, dest);
            console.log(`Saved ${file}`);
        } catch (e) {
            console.error(`Error downloading ${file}:`, e.message);
        }
    }
    console.log('All downloads completed!');
}

start();
