//! Splits a single name string, and matches it whichever way the words are ordered.
//!
//! Some programs store one string, sometimes given name first and sometimes family name first.

/// One way to read a name string: a given name and the remaining family name.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NameOrder {
    pub given: String,
    pub family: String,
}

/// The two readings of a name. One word is only a given name.
/// Two or more words can start with the given name, or end with it.
pub fn name_orders(raw: &str) -> Vec<NameOrder> {
    let words: Vec<&str> = raw.split_whitespace().collect();
    match words.as_slice() {
        [] => Vec::new(),
        [only] => vec![NameOrder {
            given: (*only).to_owned(),
            family: String::new(),
        }],
        _ => {
            let forward = NameOrder {
                given: words[0].to_owned(),
                family: words[1..].join(" "),
            };
            let backward = NameOrder {
                given: words[words.len() - 1].to_owned(),
                family: words[..words.len() - 1].join(" "),
            };
            if same_words(&forward.given, &backward.given)
                && same_words(&forward.family, &backward.family)
            {
                vec![forward]
            } else {
                vec![forward, backward]
            }
        }
    }
}

/// True when `raw` uses the same words as the display name, or as the given and family names,
/// ignoring order and case.
pub fn same_person(raw: &str, display: &str, given: Option<&str>, family: Option<&str>) -> bool {
    let wanted = tokens(raw);
    if wanted.is_empty() {
        return false;
    }
    if tokens(display) == wanted {
        return true;
    }
    let mut parts = Vec::new();
    if let Some(given) = given {
        parts.extend(tokens(given));
    }
    if let Some(family) = family {
        parts.extend(tokens(family));
    }
    parts.sort();
    !parts.is_empty() && parts == wanted
}

fn same_words(left: &str, right: &str) -> bool {
    tokens(left) == tokens(right)
}

fn tokens(text: &str) -> Vec<String> {
    let mut words: Vec<String> = text
        .split_whitespace()
        .map(str::to_lowercase)
        .filter(|word| !word.is_empty())
        .collect();
    words.sort();
    words
}

#[cfg(test)]
mod tests {
    use super::{name_orders, same_person};

    #[test]
    fn two_words_can_be_read_either_way() {
        let orders = name_orders("  Suardi   Anthony ");
        assert_eq!(orders.len(), 2);
        assert_eq!(orders[0].given, "Suardi");
        assert_eq!(orders[0].family, "Anthony");
        assert_eq!(orders[1].given, "Anthony");
        assert_eq!(orders[1].family, "Suardi");
    }

    #[test]
    fn one_word_is_only_a_given_name() {
        let orders = name_orders("Anthony");
        assert_eq!(orders.len(), 1);
        assert_eq!(orders[0].given, "Anthony");
        assert!(orders[0].family.is_empty());
    }

    #[test]
    fn the_same_words_match_in_either_order() {
        assert!(same_person(
            "Suardi Anthony",
            "Anthony Suardi",
            Some("Anthony"),
            Some("Suardi")
        ));
        assert!(!same_person(
            "Suardi Anthony",
            "Anthony",
            Some("Anthony"),
            None
        ));
    }
}
