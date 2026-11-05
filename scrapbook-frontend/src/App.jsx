import React, { useState } from 'react';
import { BookOpen, Plus } from '@phosphor-icons/react';
import JournalCover from './components/JournalCover';
import EditJournalModal from './components/EditJournalModal';
import FlipbookView from './components/FlipbookView';

export default function App() {
  const [view, setView] = useState('home');
  const [activeBookId, setActiveBookId] = useState(null);
  const [editingJournal, setEditingJournal] = useState(null); 
  const [journals, setJournals] = useState([
    { id: 1, title: 'Summer Trip', color: 'bg-rose-300', pages: [] },
    { id: 2, title: 'Design Ideas', color: 'bg-amber-300', pages: [] }
  ]);

  const activeBook = journals.find(b => b.id === activeBookId);

  // Add the handler for new pages
  const handleAddPages = (journalId, newPageUrls) => {
    setJournals(journals.map(j => 
      j.id === journalId ? { ...j, pages: [...j.pages, ...newPageUrls] } : j
    ));
  };

  const handleCreateJournal = () => {
    const newBook = { id: Date.now(), title: 'New Scrapbook', color: 'bg-teal-300', pages: [] };
    setJournals([...journals, newBook]);
  };

  const handleDelete = (id) => {
    if(window.confirm("Delete this scrapbook?")) {
      setJournals(journals.filter(j => j.id !== id));
      if (activeBookId === id) setView('home');
    }
  };

  const handleSaveEdit = (updatedJournal) => {
    setJournals(journals.map(j => j.id === updatedJournal.id ? updatedJournal : j));
    setEditingJournal(null); // Close modal
  };

  return (
    <div className="min-h-screen text-gray-800 font-sans selection:bg-amber-200 relative overflow-hidden">
      
      <EditJournalModal 
        journal={editingJournal} 
        onClose={() => setEditingJournal(null)} 
        onSave={handleSaveEdit} 
      />

      {view === 'home' && (
        <div className="flex flex-col h-screen">
          <header className="p-8 pb-0">
            <h1 className="text-3xl font-serif text-gray-700 flex items-center gap-3">
              <BookOpen size={32} weight="duotone" className="text-amber-600"/> My Journals
            </h1>
          </header>

          <div className="journal-library flex-1 flex overflow-x-auto items-center px-10 gap-10">
            {journals.map(book => (
              <JournalCover 
                key={book.id} 
                {...book}
                coverColor={book.color}
                onClick={() => { setActiveBookId(book.id); setView('book'); }}
                onEdit={() => setEditingJournal(book)}
                onDelete={() => handleDelete(book.id)}
              />
            ))}
            
            <button 
              onClick={handleCreateJournal}
              className="min-w-[240px] h-[320px] rounded-2xl border-4 border-dashed border-black/10 flex flex-col items-center justify-center gap-3 text-black/40 hover:text-black/60 hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            >
              <Plus size={48} weight="bold" />
              <span className="font-medium tracking-wide">New Journal</span>
            </button>
          </div>
        </div>
      )}

      {view === 'book' && activeBook && (
        <FlipbookView 
          journal={activeBook}
          onBack={() => setView('home')}
          onAddPages={handleAddPages}
        />
      )}
      
    </div>
  );
}