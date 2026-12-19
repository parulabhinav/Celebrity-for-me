-- Development-Only Seed Data
-- NEVER execute this file against staging or production databases.

INSERT INTO categories (slug, name, sort_order) VALUES
    ('actors', 'Actors & Film Personalities', 1),
    ('musicians', 'Musicians & Singers', 2),
    ('athletes', 'Athletes & Sports Stars', 3),
    ('creators', 'Digital Creators & Influencers', 4),
    ('comedians', 'Comedians & Hosts', 5)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO languages (code, name) VALUES
    ('en', 'English'),
    ('hi', 'Hindi'),
    ('ta', 'Tamil'),
    ('te', 'Telugu'),
    ('kn', 'Kannada'),
    ('ml', 'Malayalam'),
    ('mr', 'Marathi'),
    ('bn', 'Bengali')
ON CONFLICT (code) DO NOTHING;
