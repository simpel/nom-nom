import Foundation

/// A one-line summary of how a recipe lands with the household, combining taste,
/// effort and rotation goal (the design system's "Recipe summary" badge recipe).
/// Pure domain logic: the view layer maps `role` to colours.
struct RecipeSummary: Equatable {
    /// The colour role the badge is painted in.
    enum Role: Equatable {
        case primary
        case secondary
        case reaction(Reaction)
    }

    let title: String
    let role: Role

    /// Returns `nil` when there is nothing to say (no ratings and no effort or
    /// rotation signal).
    init?(reactions: [Reaction], effort: EffortLevel? = nil, repeatDesire: RotationGoal? = nil) {
        let total = reactions.count
        let positive = reactions.filter(\.isPositive).count
        let negative = reactions.filter(\.isNegative).count
        let crowdPleasing = total > 0 && negative == 0 && Double(positive) / Double(total) >= 0.6

        if crowdPleasing {
            if effort == .zeroTo15 {
                self.init("Quick win", .primary)
            } else if repeatDesire == .staple {
                self.init("Household favorite", .reaction(.amazing))
            } else if effort == .over60 {
                self.init("Showstopper", .primary)
            } else {
                self.init("Crowd pleaser", .reaction(.great))
            }
            return
        }

        if repeatDesire == .staple {
            self.init("Household staple", .primary)
        } else if effort == .zeroTo15 {
            self.init("Quick to make", .primary)
        } else if effort == .over60 {
            self.init("Weekend project", .primary)
        } else if negative > 0 && positive == 0 {
            self.init("Needs revision", .secondary)
        } else if total > 0 {
            self.init("Solid recipe", .primary)
        } else {
            return nil
        }
    }

    private init(_ title: String, _ role: Role) {
        self.title = title
        self.role = role
    }
}
