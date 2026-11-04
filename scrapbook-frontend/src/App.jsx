import React, { useState, useRef } from 'react';
import HTMLFlipBook from 'react-pageflip';
import axios from 'axios';
import './App.css';

// Page component requires forwardRef for react-pageflip
const Page = React.forwardRef((props, ref) => {
  return (
    <div className="page" ref={ref} style={{ padding: '20px', backgroundColor: '#fdf6e3', border: '1px solid #ddd', boxShadow: 'inset 0 0 10px rgba(0,0,0,0.1)' }}>
      <img src={props.image} alt="Scrapbook content" style={{ width: '100%', height: '80%', objectFit: 'cover', borderRadius: '8px' }} />
      <div style={{ textAlign: 'center', marginTop: '15px', fontFamily: 'cursive', color: '#555' }}>
        {props.caption || `Memory ${props.number}`}
      </div>
    </div>
  );
});

export default function App() {
  const [pages, setPages] = useState([]);
  const bookRef = useRef();

  const handleUpload = async (e) => {
    const files = e.target.files;
    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('images', files[i]);
    }

    try {
      const response = await axios.post('http://localhost:3000/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setPages(prev => [...prev, ...response.data.urls]);
    } catch (error) {
      console.error('Upload failed', error);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minHeight: '100vh', backgroundColor: '#ececec', padding: '20px' }}>
      <h1 style={{ fontFamily: 'sans-serif', color: '#333' }}>My Digital Scrapbook</h1>
      
      <div style={{ marginBottom: '20px' }}>
        <input type="file" multiple accept="image/*" onChange={handleUpload} style={{ padding: '10px' }} />
      </div>

      {pages.length > 0 ? (
        <HTMLFlipBook 
          width={400} 
          height={500} 
          size="stretch"
          minWidth={300}
          maxWidth={500}
          minHeight={400}
          maxHeight={600}
          drawShadow={true}
          flippingTime={1000}
          usePortrait={true}
          ref={bookRef}
        >
          {pages.map((url, index) => (
            <Page key={index} image={url} number={index + 1} caption="Customizable text here" />
          ))}
        </HTMLFlipBook>
      ) : (
        <p>Upload some images to start your scrapbook!</p>
      )}
    </div>
  );
}