//! Topic 1: clean code. The same job twice: one type per shape behind a
//! vtable, then one plain struct where the kind of shape is data.

use core::f32::consts::PI;

// snip:dyn
pub trait Shape {
    fn area(&self) -> f32;
}

pub struct Circle {
    pub radius: f32,
}

impl Shape for Circle {
    fn area(&self) -> f32 {
        PI * self.radius * self.radius
    }
}

// Square, Rectangle and Triangle follow the same pattern.

/// One heap object and one indirect call per shape.
#[must_use]
pub fn total_area_dyn(shapes: &[Box<dyn Shape>]) -> f32 {
    shapes.iter().map(|shape| shape.area()).sum()
}
// endsnip

pub struct Square {
    pub side: f32,
}

pub struct Rectangle {
    pub width: f32,
    pub height: f32,
}

pub struct Triangle {
    pub base: f32,
    pub height: f32,
}

impl Shape for Square {
    fn area(&self) -> f32 {
        self.side * self.side
    }
}

impl Shape for Rectangle {
    fn area(&self) -> f32 {
        self.width * self.height
    }
}

impl Shape for Triangle {
    fn area(&self) -> f32 {
        0.5 * self.base * self.height
    }
}

// snip:table
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Kind {
    Square,
    Rectangle,
    Triangle,
    Circle,
}

/// Every shape is the same 12 bytes. The kind is data, not a type.
#[derive(Clone, Copy, Debug)]
pub struct ShapeData {
    pub kind: Kind,
    pub width: f32,
    pub height: f32, // squares and circles store their one dimension twice
}

/// area = factor * width * height, for every kind.
const AREA_FACTOR: [f32; 4] = [1.0, 1.0, 0.5, PI];

#[must_use]
pub fn total_area(shapes: &[ShapeData]) -> f32 {
    shapes
        .iter()
        .map(|s| AREA_FACTOR[s.kind as usize] * s.width * s.height)
        .sum()
}
// endsnip

/// The middle step: plain data, but a branch per shape.
#[must_use]
pub fn total_area_match(shapes: &[ShapeData]) -> f32 {
    shapes
        .iter()
        .map(|s| match s.kind {
            Kind::Square | Kind::Rectangle => s.width * s.height,
            Kind::Triangle => 0.5 * s.width * s.height,
            Kind::Circle => PI * s.width * s.height,
        })
        .sum()
}

/// Builds the same shapes in both representations.
// tidy: allow-fn(boxed-elements, allocation-in-loop) builds the boxed baseline on purpose
#[must_use]
pub fn make_shapes(count: usize, seed: u64) -> (Vec<Box<dyn Shape>>, Vec<ShapeData>) {
    let mut rng = crate::Rng(seed);
    let mut boxed: Vec<Box<dyn Shape>> = Vec::with_capacity(count);
    let mut flat = Vec::with_capacity(count);
    for _ in 0..count {
        let a = (rng.below(8) + 1) as f32;
        let b = (rng.below(8) + 1) as f32;
        match rng.below(4) {
            0 => {
                boxed.push(Box::new(Square { side: a }));
                flat.push(ShapeData {
                    kind: Kind::Square,
                    width: a,
                    height: a,
                });
            }
            1 => {
                boxed.push(Box::new(Rectangle {
                    width: a,
                    height: b,
                }));
                flat.push(ShapeData {
                    kind: Kind::Rectangle,
                    width: a,
                    height: b,
                });
            }
            2 => {
                boxed.push(Box::new(Triangle { base: a, height: b }));
                flat.push(ShapeData {
                    kind: Kind::Triangle,
                    width: a,
                    height: b,
                });
            }
            _ => {
                boxed.push(Box::new(Circle { radius: a }));
                flat.push(ShapeData {
                    kind: Kind::Circle,
                    width: a,
                    height: a,
                });
            }
        }
    }
    assert_eq!(boxed.len(), count);
    assert_eq!(flat.len(), count);
    (boxed, flat)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_three_agree() {
        let (boxed, flat) = make_shapes(1000, 1);
        let expected = total_area_dyn(&boxed);
        assert!((total_area(&flat) - expected).abs() <= expected * 1e-5);
        assert!((total_area_match(&flat) - expected).abs() <= expected * 1e-5);
    }

    #[test]
    fn layout_is_twelve_bytes() {
        assert_eq!(size_of::<ShapeData>(), 12);
    }
}
