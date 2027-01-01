import SwiftUI

/// A grid or shelf tile for a recipe (components/RecipeCard/README.md): a square
/// PhotoCard `md` with the verdict Badge and the favourite heart, a two-line
/// `sans-sm` semibold title and one `sans-xs` tertiary line under it ("Italian, by Anna"; the
/// name only when the owner isn't the viewer), the block a fixed `s14` so rows align.
///
/// `s48` wide on its own; a fixed or grid-column width wins at the same 1:1 ratio.
/// The heart toggles the favourite (outlined until it is one). Long-press: add/remove
/// favourite, delete (owner only).
struct RecipeCard<Footer: View>: View {
    let recipe: Recipe
    /// Overrides the category (otherwise cuisine → recipe kind → method → "Recipe").
    var category: String?
    /// Normalised 0–1 score for the verdict Badge; defaults to the recipe's average.
    var score: Double?
    var footer: Footer

    @Environment(FoodStore.self) private var store

    init(
        recipe: Recipe,
        category: String? = nil,
        score: Double? = nil,
        @ViewBuilder footer: () -> Footer
    ) {
        self.recipe = recipe
        self.category = category
        self.score = score
        self.footer = footer()
    }

    init(
        recipe: Recipe,
        category: String? = nil,
        score: Double? = nil
    ) where Footer == EmptyView {
        self.init(recipe: recipe, category: category, score: score) { EmptyView() }
    }

    private var categoryName: String {
        if let category, !category.isEmpty { return category }
        if let cuisine = Cuisine.formatDisplayName(recipe.cuisine) { return cuisine }
        if let kind = store.recipeKind(for: recipe) { return kind.name }
        if let method = store.cookingMethod(for: recipe) { return method.name }
        return "Recipe"
    }

    private var creatorLine: String? {
        guard let ownerID = recipe.ownerID,
              ownerID != store.userID,
              let creator = store.profiles[ownerID]?.shortName else { return nil }
        return "by \(creator)"
    }

    private var resolvedScore: Double? {
        score ?? store.averageScore(forRecipe: recipe.id)
    }

    private var isFavorite: Bool { store.isFavorite(recipe: recipe) }

    private func toggleFavorite() {
        Task { await store.toggleFavorite(recipe: recipe) }
    }

    @State private var showingCreateMeal = false
    @State private var confirmDelete = false

    var body: some View {
        // bundle.css `.nn-recipe-card { gap: var(--spacing-1\.5) }`.
        VStack(alignment: .leading, spacing: DS.Spacing.s1_5) {
            PhotoCard(
                .recipe(recipe),
                size: .md,
                format: .square,
                fillsWidth: true,
                badge: resolvedScore.map { .score($0) },
                isFavorite: isFavorite,
                onToggleFavorite: toggleFavorite,
                accessibilityLabel: recipe.name
            )

            VStack(alignment: .leading, spacing: DS.Spacing.s0_5) {
                Text(recipe.name)
                    .textStyle(.sansSm, weight: .semibold)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                Text([categoryName, creatorLine].compactMap { $0 }.joined(separator: ", "))
                    .textStyle(.sansXs, tone: .tertiary, lines: 1)
            }
            // Fixed `s14` so rows align; `minHeight` so two lines at large type never overlap the footer.
            .frame(minHeight: DS.Spacing.s14, alignment: .topLeading)

            if Footer.self != EmptyView.self {
                footer
            }
        }
        .frame(idealWidth: DS.Spacing.s48, maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .contextMenu {
            Button {
                showingCreateMeal = true
            } label: {
                Label("Add meal", systemImage: "plus")
            }
            
            ShareLink(
                item: recipe.shareURL,
                subject: Text(recipe.name),
                preview: SharePreview(recipe.name)
            ) {
                Label("Share recipe", systemImage: "square.and.arrow.up")
            }

            Button(action: toggleFavorite) {
                Label(
                    isFavorite ? "Remove from favourites" : "Add to favourites",
                    systemImage: isFavorite ? "heart.slash" : "heart"
                )
            }

            if recipe.ownerID == store.userID {
                Button(role: .destructive) {
                    confirmDelete = true
                } label: {
                    Label("Delete", systemImage: "trash")
                }
            }
        }
        .sheet(isPresented: $showingCreateMeal) {
            MealEditorView(mealID: nil, prefilledRecipeID: recipe.id)
        }
        .alert("Delete Recipe?", isPresented: $confirmDelete) {
            Button("Cancel", role: .cancel) {}
            Button("Delete", role: .destructive) {
                Task { await store.delete(recipe: recipe) }
            }
        } message: {
            Text("This will permanently delete the recipe for everyone.")
        }
    }
}

private struct RecipeCardGallery: View {
    var body: some View {
        NomNomPreview(inNavigationStack: false) { store in
            ScrollView {
                LazyVGrid(
                    columns: [GridItem(.flexible(), spacing: DS.Spacing.s3), GridItem(.flexible())],
                    spacing: DS.Spacing.s4
                ) {
                    ForEach(store.recipes.prefix(4)) { recipe in
                        RecipeCard(recipe: recipe, score: 0.8)
                    }
                    if let recipe = store.recipes.first {
                        RecipeCard(recipe: recipe, category: "Weeknight") {
                            Text("Fits the household's taste").textStyle(.sansSm, tone: .tertiary)
                        }
                    }
                }
                .padding(DS.Spacing.gutter)
            }
            .background(DS.Color.bg)
        }
    }
}

#Preview("Light") { RecipeCardGallery() }
#Preview("Dark") { RecipeCardGallery().preferredColorScheme(.dark) }
