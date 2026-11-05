import React, { useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';
import { CaretLeft, Image as ImageIcon } from '@phosphor-icons/react';

const Page = React.forwardRef(({ image, number }, ref) => (
  <div className="bg-[#fdf6e3] overflow-hidden shadow-inner border border-black/5" ref={ref}>
    {/* using object-cover ensures the image fills the new ratios beautifully without white gaps */}
    <img 
      src={image} 
      alt={`Page ${number}`} 
      className="w-full h-full object-cover shadow-sm" 
    />
  </div>
));

export default function FlipbookView({ journal, onBack, onAddPages }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef(null);

  // Define ratio dimensions
  const ratioConfig = {
    portrait: { w: 400, h: 560 }, // Classic book
    landscape: { w: 560, h: 400 }, // Photo album
    square: { w: 500, h: 500 }    // Instagram style
  };
  
  // Fallback to portrait if old data doesn't have a ratio
  const dim = ratioConfig[journal.ratio] || ratioConfig.portrait;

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
      <header className="flex items-center justify-between p-4 bg-white/50 backdrop-blur-md rounded-2xl shadow-sm mb-6 max-w-4xl mx-auto w-full shrink-0">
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

      <div className="flex-1 flex items-center justify-center drop-shadow-2xl overflow-hidden pb-10">
        {journal.pages?.length > 0 ? (
          <HTMLFlipBook 
            width={dim.w} 
            height={dim.h} 
            size="stretch" 
            minWidth={250} 
            maxWidth={dim.w} 
            minHeight={250} 
            maxHeight={dim.h} 
            maxShadowOpacity={0.4} 
            showCover={true} 
            mobileScrollSupport={true} // Accessibility: prevents getting stuck on mobile
            usePortrait={true} // Accessibility: drops to 1 page on small screens
            flippingTime={800} // Smoother, heavier paper feel
            swipeDistance={30} // Easier to trigger on touch
            className="bg-transparent"
          >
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