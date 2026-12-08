# Protected preview

This site stores its private content as AES-256-GCM encrypted files. The passphrase is not stored in this repository.

Decryption happens in the visitor’s browser using PBKDF2-SHA-256 (600,000 iterations). Sessions are held in memory and cleared on logout.
