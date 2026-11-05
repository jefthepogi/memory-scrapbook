import React, { useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';
import { CaretLeft, Image as ImageIcon } from '@phosphor-icons/react';

const Page = React.forwardRef(({ image, number }, ref) => (
  <div className="bg-[#fdf6e3] overflow-hidden shadow-inner border border-black/5" ref={ref}>
    <div className="w-full h-full p-4 flex flex-col items-center justify-center">
      <img src={image} alt={`Page ${number}`} className="max-w-full max-h-full object-contain shadow-md rounded-sm" />
    </div>
  </div>
));

export default function FlipbookView({ journal, onBack, onAddPages }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef(null);

  // Convert local file to Base64 string for database storage
  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
  });

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    
    setIsProcessing(true);
    try {
      // Process all files entirely locally
      const base64Images = await Promise.all(files.map(fileToBase64));
      onAddPages(journal.id, base64Images);
    } catch (error) {
      console.error('Failed to process local images', error);
    } finally {
      setIsProcessing(false);
      e.target.value = null; 
    }
  };

  return (
    <div className="flex flex-col h-screen p-4 relative z-10">
      <header className="flex items-center justify-between p-4 bg-white/50 backdrop-blur-md rounded-2xl shadow-sm mb-6 max-w-4xl mx-auto w-full">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 font-medium px-4 py-2 rounded-lg hover:bg-black/5 transition-colors">
          <CaretLeft size={20} weight="bold" /> Library
        </button>
        <h2 className="font-serif text-xl">{journal.title}</h2>
        <div>
          <input type="file" multiple accept="image/*" className="hidden" ref={fileInputRef} onChange={handleUpload} />
          <button 
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="flex items-center gap-2 bg-amber-100 text-amber-900 px-4 py-2 rounded-lg hover:bg-amber-200 transition-colors font-medium shadow-sm disabled:opacity-50"
          >
            <ImageIcon size={20} />
            {isProcessing ? 'Processing...' : 'Add Pages'}
          </button>
        </div>
      </header>

      {/* Render Flipbook as usual */}
      <div className="flex-1 flex items-center justify-center drop-shadow-2xl">
        {journal.pages?.length > 0 ? (
          <HTMLFlipBook width={450} height={600} size="stretch" minWidth={315} maxWidth={450} minHeight={420} maxHeight={600} maxShadowOpacity={0.5} showCover={true} className="bg-transparent">
            {journal.pages.map((url, index) => (
              <Page key={index} image={url} number={index + 1} />
            ))}
          </HTMLFlipBook>
        ) : (
          <div className="text-center text-gray-400 font-serif text-lg">Empty journal.</div>
        )}
      </div>
    </div>
  );
}