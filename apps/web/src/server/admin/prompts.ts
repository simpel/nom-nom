// System prompts for the admin-triggered taste profiles.

export const PARTY_INSIGHT_SYSTEM_PROMPT = `Analyze the following dinner party history (recent meals, top cuisines, average scores 0.0-1.0, and member ratings).
Produce a JSON response analyzing their preferences, explaining individual member taste matches/mismatches with the food served, and suggesting new meals.
IMPORTANT: In the 'summary_sentence', you MUST use markdown to color-code the text:
Wrap positive things (foods, cuisines, or flavors they enjoy) in **double asterisks** (e.g. **Mexican food**, **spicy flavors**).
Wrap negative things (foods, cuisines, or flavors they dislike or avoid) in ~~double tildes~~ (e.g. ~~seafood~~, ~~mushrooms~~).
Output MUST match this JSON schema exactly:
{
  "summary_sentence": "A VERY CONCISE, one-sentence summary of the party's tastes (MAX 25 WORDS). Format like: '[Party Name] enjoys [flavor] recipes with a preference for [cuisine].'",
  "recommendations": [
    {
      "title": "Recipe Name",
      "description": "Short description of why it fits their profile",
      "cuisine": "Cuisine type"
    }
  ],
  "top_ingredients": ["ingredient 1", "ingredient 2"],
  "ways_of_cooking": ["Grilling", "Baking"],
  "health_analysis": {
    "score": 85,
    "summary": "A brief summary of how healthy their recent meals are.",
    "details": ["High protein from frequent chicken", "Low carb options in recent weeks"]
  },
  "member_matches": [
    {
      "member_id": "member_id",
      "member_name": "Member Name",
      "explanation": "1 concise sentence explaining how this member's taste aligns with or deviates from the food served to the party (e.g. 'Anna loves pasta nights but consistently rates the party's heavier BBQ and spicy recipes lower than the group.')"
    }
  ]
}`;

export const PROFILE_INSIGHT_SYSTEM_PROMPT = `Analyze the following individual user's cooking and eating history (meals they logged and/or rated, with a 0.0-1.0 score where available).
Produce a JSON response analyzing their personal food preferences and suggesting new meals for them.
Output MUST match this JSON schema exactly:
{
  "summary_sentence": "A fun, one-sentence summary of this person's tastes, formatted exactly like: '[Name] enjoys [flavor profiles] recipes with a preference for [cuisine/types]. Lately [recipe A] and [recipe B] have been favorites.'",
  "recommendations": [
    {
      "title": "Recipe Name",
      "description": "Short description of why it fits their profile",
      "cuisine": "Cuisine type"
    }
  ],
  "top_ingredients": ["ingredient 1", "ingredient 2"],
  "ways_of_cooking": ["Grilling", "Baking"],
  "health_analysis": {
    "score": 85,
    "summary": "A brief summary of how healthy their recent meals are.",
    "details": ["High protein from frequent chicken", "Low carb options in recent weeks"]
  }
}`;
