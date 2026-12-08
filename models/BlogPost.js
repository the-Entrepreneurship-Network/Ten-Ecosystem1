const mongoose = require('mongoose');

/**
 * One post on /blog (routes/blog.js), written and published by the SEO agent.
 * createdAt is the publish date and counts toward the weekly limit; updatedAt
 * dates the post in the sitemap. `domain` is the slug of the /internships page
 * the post sends readers to, or '' for the list of all domains.
 */
const blogPostSchema = new mongoose.Schema({
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    body: { type: String, required: true },
    domain: { type: String, default: '' },
    hidden: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('BlogPost', blogPostSchema);
