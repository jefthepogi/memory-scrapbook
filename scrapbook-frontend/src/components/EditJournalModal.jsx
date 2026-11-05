import React, { useState, useEffect } from 'react';

const colors = ['bg-rose-300', 'bg-amber-300', 'bg-teal-300', 'bg-sky-300', 'bg-indigo-300', 'bg-stone-300'];
const ratios = [
  { id: 'portrait', label: 'Portrait (Book)' },
  { id: 'landscape', label: 'Landscape (Album)' },
  { id: 'square', label: 'Square (Grid)' }
];

export default function EditJournalModal({ journal, onClose, onSave }) {
  // Local state for the form, initialized by the incoming journal prop
  const [formData, setFormData] = useState(journal);

  // Reset form if a different journal is selected
  useEffect(() => {
    setFormData(journal);
  }, [journal]);

  if (!journal || !formData) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center">
      <form onSubmit={handleSubmit} className="bg-[#f4ece6] p-6 rounded-xl shadow-2xl w-80">
        <h3 className="font-serif text-xl mb-4">Edit Scrapbook</h3>
        
        <label className="block text-sm font-medium text-gray-600 mb-1">Title</label>
        <input 
          type="text" 
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          className="w-full p-2 mb-4 rounded border border-gray-300 outline-none focus:ring-2 focus:ring-amber-400"
          autoFocus
        />

        <label className="block text-sm font-medium text-gray-600 mb-1">Format</label>
        <select
          value={formData.ratio || 'portrait'}
          onChange={(e) => setFormData({ ...formData, ratio: e.target.value })}
          className="w-full p-2 mb-4 rounded border border-gray-300 outline-none focus:ring-2 focus:ring-amber-400 bg-white"
        >
          {ratios.map(r => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
        
        <label className="block text-sm font-medium text-gray-600 mb-1">Cover Color</label>
        <div className="flex gap-2 justify-center mb-6">
          {colors.map(color => (
            <button 
              key={color} 
              type="button"
              onClick={() => setFormData({ ...formData, color })}
              className={`w-8 h-8 rounded-full ${color} ${formData.color === color ? 'ring-2 ring-offset-2 ring-gray-800' : ''}`}
            />
          ))}
        </div>
        
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded text-gray-600 hover:bg-gray-200">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded bg-gray-800 text-white hover:bg-gray-900">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}