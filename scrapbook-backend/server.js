require('dotenv').config();

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const ImageKit = require('imagekit');

const app = express();
app.use(cors());

// Initialize ImageKit with your credentials
const imagekit = new ImageKit({
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY
});

// Use memory storage to pass the file buffer directly to ImageKit
const storage = multer.memoryStorage();
const upload = multer({ storage });

app.post('/upload', upload.array('images', 10), async (req, res) => {
  try {
    // Map over all uploaded files and create an array of upload promises
    const uploadPromises = req.files.map(file => {
      return imagekit.upload({
        file: file.buffer, // Send the buffer directly
        fileName: file.originalname, // ImageKit handles unique naming if conflicts occur
        folder: '/digital-scrapbook'
      });
    });

    // Wait for all images to upload to ImageKit
    const results = await Promise.all(uploadPromises);
    
    // Extract the ImageKit URL endpoints
    const fileUrls = results.map(result => result.url);
    
    res.json({ urls: fileUrls });
  } catch (error) {
    console.error('ImageKit upload error:', error);
    res.status(500).json({ error: 'Failed to upload images' });
  }
});

app.listen(3000, () => console.log('Server running on port 3000'));