import React from 'react';
import { Trash, PencilSimple } from '@phosphor-icons/react';

export default function JournalCover({ title, coverColor, onClick, onEdit, onDelete }) {
  return (
    <div 
      onClick={onClick}
      className={`journal-card rounded-r-2xl rounded-l-md cursor-pointer flex flex-col items-center justify-center p-4 ${coverColor}`}
    >
      <div className="journal-actions">
        <button 
          onClick={(e) => { e.stopPropagation(); onEdit(); }} 
          className="bg-white/80 p-2 rounded-full text-gray-700 hover:bg-white hover:text-blue-600 shadow"
        >
          <PencilSimple size={16} weight="bold" />
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); onDelete(); }} 
          className="bg-white/80 p-2 rounded-full text-gray-700 hover:bg-white hover:text-red-600 shadow"
        >
          <Trash size={16} weight="bold" />
        </button>
      </div>
      <div className="bg-white/90 px-4 py-2 rounded shadow-sm text-center font-serif text-gray-800 tracking-wide w-full">
        {title}
      </div>
    </div>
  );
}