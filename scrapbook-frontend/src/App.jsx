import React, { useState, useRef } from 'react';
import { BookOpen, Plus, DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import JournalCover from './components/JournalCover';
import EditJournalModal from './components/EditJournalModal';
import FlipbookView from './components/FlipbookView';

export default function App() {
  const [view, setView] = useState('home');
  const [activeBookId, setActiveBookId] = useState(null);
  const [editingJournal, setEditingJournal] = useState(null); 
  const importInputRef = useRef(null);

  // Subscribe directly to the local IndexedDB
  const journals = useLiveQuery(() => db.journals.toArray(), []) || [];
  const activeBook = journals.find(b => b.id === activeBookId);

  // --- CRUD Operations ---
  const handleCreateJournal = async () => {
    await db.journals.add({
      id: crypto.randomUUID(), // Standardized local unique ID
      title: 'New Scrapbook',
      color: 'bg-teal-300',
      ratio: 'portrait', 
      pages: []
    });
  };

  const handleDelete = async (id) => {
    if(window.confirm("Delete this scrapbook locally?")) {
      await db.journals.delete(id);
      if (activeBookId === id) setView('home');
    }
  };

  const handleSaveEdit = async (updatedJournal) => {
    await db.journals.put(updatedJournal);
    setEditingJournal(null);
  };

  const handleAddPages = async (journalId, newPageBase64Strings) => {
    const journal = await db.journals.get(journalId);
    await db.journals.update(journalId, {
      pages: [...(journal.pages || []), ...newPageBase64Strings]
    });
  };

  // --- Import / Export Architecture ---
  const handleExport = async () => {
    const allData = await db.journals.toArray();
    const blob = new Blob([JSON.stringify(allData)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `scrapbook-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const importedData = JSON.parse(event.target.result);
        // Wipe existing local DB and replace with imported collection
        await db.transaction('rw', db.journals, async () => {
          await db.journals.clear();
          await db.journals.bulkAdd(importedData);
        });
        alert('Collections imported successfully!');
      } catch (err) {
        alert('Invalid backup file.');
        console.error(err);
      }
    };
    reader.readAsText(file);
    e.target.value = null; // Reset input
  };

  return (
    <div className="min-h-screen text-gray-800 font-sans selection:bg-amber-200 relative overflow-hidden">
      
      {editingJournal && (
        <EditJournalModal journal={editingJournal} onClose={() => setEditingJournal(null)} onSave={handleSaveEdit} />
      )}

      {view === 'home' && (
        <div className="flex flex-col h-screen">
          <header className="p-8 pb-0 flex justify-between items-center w-full">
            <h1 className="text-3xl font-serif text-gray-700 flex items-center gap-3">
              <BookOpen size={32} weight="duotone" className="text-amber-600"/> My Journals
            </h1>
            
            {/* System Actions */}
            <div className="flex gap-4">
              <button onClick={handleExport} className="flex items-center gap-2 bg-white px-4 py-2 rounded shadow-sm text-gray-600 hover:text-gray-900 transition-colors">
                <DownloadSimple size={18} weight="bold" /> Export Data
              </button>
              
              <input type="file" accept=".json" className="hidden" ref={importInputRef} onChange={handleImport} />
              <button onClick={() => importInputRef.current?.click()} className="flex items-center gap-2 bg-white px-4 py-2 rounded shadow-sm text-gray-600 hover:text-gray-900 transition-colors">
                <UploadSimple size={18} weight="bold" /> Import
              </button>
            </div>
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
            
            <button onClick={handleCreateJournal} className="min-w-[240px] h-[320px] rounded-2xl border-4 border-dashed border-black/10 flex flex-col items-center justify-center gap-3 text-black/40 hover:text-black/60 hover:bg-black/5 transition-colors cursor-pointer shrink-0">
              <Plus size={48} weight="bold" />
              <span className="font-medium tracking-wide">New Journal</span>
            </button>
          </div>
        </div>
      )}

      {view === 'book' && activeBook && (
        <FlipbookView journal={activeBook} onBack={() => setView('home')} onAddPages={handleAddPages} />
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