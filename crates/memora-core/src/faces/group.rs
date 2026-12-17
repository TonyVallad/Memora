//! Matching a face to people already identified, and grouping the ones that aren't.
//!
//! Cosine similarity is the SFace score: 1 is the same vector, 0 is unrelated.
//! Clustering walks faces in an order derived from `seed`, so the same library and
//! seed produce the same groups.

use uuid::Uuid;

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    let mut dot = 0f32;
    let mut left = 0f32;
    let mut right = 0f32;
    for (x, y) in a.iter().zip(b) {
        dot += x * y;
        left += x * x;
        right += y * y;
    }
    let denom = left.sqrt() * right.sqrt();
    if denom == 0.0 { 0.0 } else { dot / denom }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PersonScore {
    pub person_id: Uuid,
    pub score: f32,
}

/// Best score per person, highest first. A person is skipped when `query` is close to
/// an embedding that was already rejected for them.
pub fn rank(
    query: &[f32],
    known: &[(Uuid, Vec<f32>)],
    rejected: &[(Uuid, Vec<f32>)],
    limit: usize,
) -> Vec<PersonScore> {
    let mut best: Vec<PersonScore> = Vec::new();
    for (person, embedding) in known {
        if rejected
            .iter()
            .any(|(id, sample)| id == person && cosine(query, sample) >= REJECTION_MATCH)
        {
            continue;
        }
        let score = cosine(query, embedding);
        match best.iter_mut().find(|item| item.person_id == *person) {
            Some(item) if score > item.score => item.score = score,
            Some(_) => {}
            None => best.push(PersonScore {
                person_id: *person,
                score,
            }),
        }
    }
    best.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    best.truncate(limit);
    best
}

/// Same face we already refused, not merely the same person in another picture.
const REJECTION_MATCH: f32 = 0.8;

/// Groups by single linkage. `threshold` is the minimum cosine to join a group.
pub fn cluster(faces: &[(Uuid, Vec<f32>)], threshold: f32, seed: u64) -> Vec<Vec<Uuid>> {
    let mut order: Vec<usize> = (0..faces.len()).collect();
    shuffle(&mut order, seed);
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for index in order {
        let embedding = &faces[index].1;
        let mut best: Option<(usize, f32)> = None;
        for (group_index, group) in groups.iter().enumerate() {
            let score = group
                .iter()
                .map(|member| cosine(embedding, &faces[*member].1))
                .fold(0f32, f32::max);
            if score >= threshold && best.is_none_or(|(_, current)| score > current) {
                best = Some((group_index, score));
            }
        }
        if let Some((group_index, _)) = best {
            groups[group_index].push(index);
        } else {
            groups.push(vec![index]);
        }
    }
    groups
        .into_iter()
        .filter(|group| group.len() > 1)
        .map(|group| group.into_iter().map(|index| faces[index].0).collect())
        .collect()
}

fn shuffle(items: &mut [usize], mut seed: u64) {
    if seed == 0 {
        seed = 1;
    }
    for index in (1..items.len()).rev() {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let swap = (seed >> 33) as usize % (index + 1);
        items.swap(index, swap);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id(n: u128) -> Uuid {
        Uuid::from_u128(n)
    }

    #[test]
    fn identical_vectors_score_one() {
        let vector = vec![0.0, 0.6, 0.8];
        assert!((cosine(&vector, &vector) - 1.0).abs() < 1e-5);
    }

    #[test]
    fn a_rejected_person_is_not_offered_for_the_same_face() {
        let paul = id(1);
        let known = vec![(paul, vec![1.0, 0.0])];
        let rejected = vec![(paul, vec![1.0, 0.0])];
        assert!(rank(&[1.0, 0.0], &known, &rejected, 3).is_empty());
    }

    #[test]
    fn clustering_is_stable_for_a_seed() {
        let faces = vec![
            (id(1), vec![1.0, 0.0]),
            (id(2), vec![0.99, 0.01]),
            (id(3), vec![0.0, 1.0]),
            (id(4), vec![0.01, 0.99]),
        ];
        let once = cluster(&faces, 0.9, 7);
        let twice = cluster(&faces, 0.9, 7);
        assert_eq!(once, twice);
        assert_eq!(once.len(), 2);
    }
}
