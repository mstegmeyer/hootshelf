UPDATE audio_track SET path = (SELECT book_file.path FROM book_file WHERE book_file.id = audio_track.file_id) || '/' || path;
